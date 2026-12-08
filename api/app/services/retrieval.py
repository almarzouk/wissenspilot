"""Permission-aware hybrid retrieval.

One SQL statement applies tenant isolation, collection permissions, per-document permissions,
vector similarity (pgvector, cosine) and German full-text search, fused with reciprocal rank
fusion. Chunks a user may not read never leave the database, and a permission change takes
effect on the next question without re-indexing.
"""

import re
import uuid
from dataclasses import dataclass, field

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import ConfigVersion

from .embedding import get_embedder, score_floor
from .textproc import content_terms, lexical_overlap

STRONG_MARGIN = 0.2
_TERM = re.compile(r"[a-zäöüß0-9]{3,}", re.IGNORECASE)


@dataclass
class Hit:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    title: str
    collection: str
    page: int
    heading: str
    content: str
    char_start: int
    char_end: int
    similarity: float
    fulltext: float
    fused: float
    lexical: int = 0


@dataclass
class RetrievalResult:
    hits: list[Hit] = field(default_factory=list)
    candidates: int = 0
    top_score: float = 0.0
    answerable: bool = False
    min_score: float = 0.0


def fts_query(question: str) -> str:
    """OR-query of the question's words; codes like E-214 / BM-400 are joined (e214, bm400) exactly like
    the indexed text, because the German parser would otherwise read "-214" as a negative number."""
    q = re.sub(r"([A-Za-z])-([0-9])", r"\1\2", question)
    terms = list(dict.fromkeys(t.lower() for t in _TERM.findall(q)))[:16]
    return " | ".join(terms)


SQL = text(
    """
WITH allowed AS (
    SELECT d.id, d.title, col.name AS collection
    FROM documents d
    JOIN collections col ON col.id = d.collection_id AND col.tenant_id = :tid
    WHERE d.tenant_id = :tid AND d.status = 'ready'
      AND (
        col.visibility = 'public'
        OR (NOT :public_only AND EXISTS (
            SELECT 1 FROM collection_permissions cp
            JOIN group_members gm ON gm.group_id = cp.group_id AND gm.user_id = :uid
            WHERE cp.collection_id = col.id))
      )
      AND (
        NOT EXISTS (SELECT 1 FROM document_permissions dp WHERE dp.document_id = d.id)
        OR (NOT :public_only AND EXISTS (
            SELECT 1 FROM document_permissions dp
            JOIN group_members gm ON gm.group_id = dp.group_id AND gm.user_id = :uid
            WHERE dp.document_id = d.id))
      )
),
vec AS (
    SELECT c.id, row_number() OVER (ORDER BY c.embedding <=> CAST(:q AS vector)) AS r
    FROM chunks c JOIN allowed a ON a.id = c.document_id
    WHERE c.tenant_id = :tid AND NOT c.flagged_injection
    ORDER BY c.embedding <=> CAST(:q AS vector)
    LIMIT :n
),
ft AS (
    SELECT c.id, row_number() OVER (ORDER BY ts_rank_cd(c.tsv, to_tsquery('german', :fts)) DESC) AS r,
           ts_rank_cd(c.tsv, to_tsquery('german', :fts)) AS rank
    FROM chunks c JOIN allowed a ON a.id = c.document_id
    WHERE c.tenant_id = :tid AND NOT c.flagged_injection AND :fts <> ''
      AND c.tsv @@ to_tsquery('german', :fts)
    ORDER BY rank DESC
    LIMIT :n
)
SELECT c.id, c.document_id, a.title, a.collection, c.page, c.heading, c.content, c.char_start, c.char_end,
       1 - (c.embedding <=> CAST(:q AS vector)) AS sim,
       coalesce(ft.rank, 0) AS ft_rank,
       coalesce(1.0 / (60 + vec.r), 0) + coalesce(1.0 / (60 + ft.r), 0) AS rrf
FROM chunks c
JOIN allowed a ON a.id = c.document_id
LEFT JOIN vec ON vec.id = c.id
LEFT JOIN ft ON ft.id = c.id
WHERE vec.id IS NOT NULL OR ft.id IS NOT NULL
"""
)


def retrieve(
    db: Session,
    tenant_id: uuid.UUID,
    question: str,
    *,
    user_id: uuid.UUID | None,
    config: ConfigVersion | None = None,
    public_only: bool = False,
    top_k: int | None = None,
) -> RetrievalResult:
    """Return the best permitted passages. user_id=None (widget) means public collections only."""
    if user_id is None:
        public_only = True
    k = top_k or (config.top_k if config else 5)
    min_score = config.min_score if config else score_floor()
    qvec = get_embedder().embed([question])[0]
    rows = db.execute(
        SQL,
        {
            "tid": tenant_id,
            "uid": user_id or uuid.UUID(int=0),
            "public_only": public_only,
            "q": "[" + ",".join(f"{x:.6f}" for x in qvec) + "]",
            "fts": fts_query(question),
            "n": max(40, k * 8),
        },
    ).all()
    hits = [
        Hit(
            chunk_id=r.id,
            document_id=r.document_id,
            title=r.title,
            collection=r.collection,
            page=r.page,
            heading=r.heading,
            content=r.content,
            char_start=r.char_start,
            char_end=r.char_end,
            similarity=float(r.sim),
            fulltext=float(r.ft_rank),
            fused=float(r.rrf),
        )
        for r in rows
    ]
    # A passage counts as relevant if it is semantically close AND (very close OR shares a content word
    # with the question, also inside German compounds). This keeps "Weihnachtsfeier" from matching
    # "Weihnachtsgeld" just because the vectors are similar.
    # Final ranking: semantic similarity, plus key-term matches (codes and model numbers weigh more)
    # and the normalised full-text rank. Candidates come from both the vector and the full-text list.
    terms = content_terms(question)
    strong = min_score + STRONG_MARGIN
    max_ft = max((h.fulltext for h in hits), default=0.0) or 1.0
    for h in hits:
        h.lexical = lexical_overlap(terms, f"{h.title} {h.heading} {h.content}")
        h.fused = h.similarity + 0.05 * min(h.lexical, 6) + 0.1 * (h.fulltext / max_ft)
    relevant = [h for h in hits if h.similarity >= min_score and (h.similarity >= strong or h.lexical > 0)]
    relevant.sort(key=lambda h: h.fused, reverse=True)
    # A question naming a code or model number (E-214, BM-400) is about exactly that item:
    # if some passages contain every code, the others are not relevant.
    codes = [t for t in terms if any(ch.isdigit() for ch in t)]
    if codes:
        exact = [h for h in relevant if all(c in f"{h.title} {h.heading} {h.content}".lower() for c in codes)]
        if exact:
            relevant = exact
    per_doc: dict[uuid.UUID, int] = {}
    chosen: list[Hit] = []
    for h in relevant:
        if per_doc.get(h.document_id, 0) >= 2:
            continue
        per_doc[h.document_id] = per_doc.get(h.document_id, 0) + 1
        chosen.append(h)
        if len(chosen) >= k:
            break
    top = max((h.similarity for h in hits), default=0.0)
    return RetrievalResult(hits=chosen, candidates=len(hits), top_score=top, answerable=bool(chosen), min_score=min_score)
