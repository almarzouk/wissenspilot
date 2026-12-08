"""Golden-set evaluation of a retrieval configuration.

Each run re-chunks the tenant's documents with the configuration under test and builds a
temporary in-memory index, so a change in chunk size can be measured before anything is
re-indexed. Baseline and candidate are always measured the same way.
"""

import uuid
from collections import OrderedDict
from dataclasses import dataclass

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    ConfigVersion,
    Document,
    DocumentVersion,
    EvalQuestion,
    EvalResult,
    EvalRun,
    EvalSet,
    now,
)

from .embedding import get_embedder, tokenize
from .textproc import chunk_pages, looks_like_injection

_cache: "OrderedDict[str, list[float]]" = OrderedDict()
_CACHE_MAX = 20_000


def _embed_cached(texts: list[str]) -> np.ndarray:
    missing = [t for t in dict.fromkeys(texts) if t not in _cache]
    if missing:
        for t, v in zip(missing, get_embedder().embed(missing), strict=True):
            _cache[t] = v
            if len(_cache) > _CACHE_MAX:
                _cache.popitem(last=False)
    return np.array([_cache[t] for t in texts], dtype=np.float32)


@dataclass
class _Idx:
    doc_ids: list[uuid.UUID]
    texts: list[str]
    tokens: list[set[str]]
    matrix: np.ndarray


def _build_index(db: Session, tenant_id: uuid.UUID, cfg: ConfigVersion) -> _Idx:
    rows = db.execute(
        select(Document, DocumentVersion)
        .join(
            DocumentVersion,
            (DocumentVersion.document_id == Document.id) & (DocumentVersion.version == Document.current_version),
        )
        .where(Document.tenant_id == tenant_id, Document.status == "ready")
    ).all()
    doc_ids, texts, embed_texts = [], [], []
    for doc, ver in rows:
        for d in chunk_pages(ver.pages or [], doc.title, cfg.chunk_size, cfg.chunk_overlap):
            if looks_like_injection(d.content):
                continue
            doc_ids.append(doc.id)
            texts.append(d.content)
            embed_texts.append(f"{doc.title}. {d.heading}. {d.content}")
    matrix = _embed_cached(embed_texts) if embed_texts else np.zeros((0, 384), dtype=np.float32)
    return _Idx(doc_ids, texts, [{w[:5] for w in tokenize(t)} for t in texts], matrix)


def _search(idx: _Idx, question: str, k: int) -> list[tuple[uuid.UUID, float]]:
    if not idx.texts:
        return []
    q = _embed_cached([question])[0]
    sims = idx.matrix @ q
    qt = {w[:5] for w in tokenize(question) if len(w) > 3}
    kw = np.array([len(qt & t) / (len(qt) or 1) for t in idx.tokens], dtype=np.float32)
    order = np.argsort(-(sims + 0.15 * kw))
    seen: dict[uuid.UUID, float] = {}
    for i in order:
        d = idx.doc_ids[int(i)]
        if d not in seen:
            seen[d] = float(sims[int(i)])
        if len(seen) >= k:
            break
    return list(seen.items())


def execute_run(db: Session, run: EvalRun) -> None:
    cfg = db.get(ConfigVersion, run.config_version_id)
    eval_set = db.get(EvalSet, run.eval_set_id)
    assert cfg is not None and eval_set is not None
    run.status = "running"
    db.flush()
    questions = db.scalars(select(EvalQuestion).where(EvalQuestion.eval_set_id == eval_set.id)).all()
    idx = _build_index(db, run.tenant_id, cfg)
    hits = ranks = grounded = answered_n = 0
    rr_sum = 0.0
    na_total = na_ok = 0
    for q in questions:
        found = _search(idx, q.question, cfg.top_k)
        top = found[0][1] if found else 0.0
        answered = top >= cfg.min_score
        rank = next((i + 1 for i, (d, _) in enumerate(found) if d == q.expected_document_id), None)
        hit = bool(answered and rank is not None and not q.expect_no_answer)
        is_grounded = bool(answered and rank is not None and rank <= 3)
        if q.expect_no_answer:
            na_total += 1
            na_ok += not answered
        else:
            ranks += 1
            hits += hit
            rr_sum += (1.0 / rank) if hit and rank else 0.0
            if answered:
                answered_n += 1
                grounded += is_grounded
        db.add(
            EvalResult(
                run_id=run.id,
                question_id=q.id,
                hit=hit,
                rank=rank,
                answered=answered,
                grounded=is_grounded,
                top_score=round(top, 4),
                retrieved=[{"document_id": str(d), "score": round(s, 3)} for d, s in found],
            )
        )
    run.question_count = len(questions)
    run.hit_rate = hits / ranks if ranks else 0.0
    run.mrr = rr_sum / ranks if ranks else 0.0
    run.groundedness = grounded / answered_n if answered_n else 0.0
    run.no_answer_accuracy = na_ok / na_total if na_total else None
    run.status = "done"
    run.finished_at = now()
    _gate(db, run, cfg, eval_set)
    db.flush()


def baseline_run(db: Session, tenant_id: uuid.UUID, eval_set_id: uuid.UUID) -> EvalRun | None:
    active = db.scalar(select(ConfigVersion).where(ConfigVersion.tenant_id == tenant_id, ConfigVersion.status == "active"))
    if active is None:
        return None
    return db.scalar(
        select(EvalRun)
        .where(EvalRun.eval_set_id == eval_set_id, EvalRun.config_version_id == active.id, EvalRun.status == "done")
        .order_by(EvalRun.created_at.desc())
    )


def _gate(db: Session, run: EvalRun, cfg: ConfigVersion, eval_set: EvalSet) -> None:
    """A candidate configuration is approved only if it does not regress beyond the set's tolerance."""
    if cfg.status != "evaluating":
        return
    base = baseline_run(db, run.tenant_id, eval_set.id)
    pct = lambda v: f"{(v or 0) * 100:.0f} %".replace(".", ",")  # noqa: E731
    if base is None or base.hit_rate is None:
        cfg.status = "approved"
        cfg.decision = f"Freigegeben: Trefferquote {pct(run.hit_rate)} (kein Vergleichslauf vorhanden)."
        return
    drop = (base.hit_rate or 0) - (run.hit_rate or 0)
    if drop > eval_set.max_regression:
        cfg.status = "rejected"
        cfg.decision = (
            f"Abgelehnt: Trefferquote fällt von {pct(base.hit_rate)} auf {pct(run.hit_rate)} "
            f"(erlaubt sind höchstens {pct(eval_set.max_regression)} Verlust). Die aktive Konfiguration bleibt."
        )
    else:
        cfg.status = "approved"
        cfg.decision = f"Freigegeben: Trefferquote {pct(run.hit_rate)} gegenüber {pct(base.hit_rate)} der aktiven Konfiguration."
