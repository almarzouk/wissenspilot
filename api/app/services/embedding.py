"""Embedding providers behind one interface.

* fastembed: multilingual MiniLM (ONNX, CPU, 384 dims) running locally, so no document text
  leaves the server for indexing.
* hashing: deterministic feature hashing (same 384 dims) for unit tests and very small machines.
"""

import hashlib
import itertools
import math
import re
import threading
from typing import Protocol

import numpy as np

from app.core.config import get_settings
from app.models import EMBED_DIM

_WORD = re.compile(r"[a-zäöüß0-9]+", re.IGNORECASE)


def tokenize(text: str) -> list[str]:
    return [w.lower() for w in _WORD.findall(text)]


class Embedder(Protocol):
    name: str

    def embed(self, texts: list[str]) -> list[list[float]]: ...


class HashingEmbedder:
    name = "hashing-384"

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [self._one(t) for t in texts]

    def _one(self, text: str) -> list[float]:
        vec = np.zeros(EMBED_DIM, dtype=np.float32)
        toks = tokenize(text)
        feats = toks + [f"{a}_{b}" for a, b in itertools.pairwise(toks)]
        for f in feats:
            # light stemming so "Urlaubs"/"Urlaub" collide
            key = f[:6] if "_" not in f else f
            h = int.from_bytes(hashlib.blake2b(key.encode(), digest_size=8).digest(), "big")
            vec[h % EMBED_DIM] += 1.0 if (h >> 32) & 1 else -1.0
        n = float(np.linalg.norm(vec))
        return (vec / n).tolist() if n > 0 else vec.tolist()


class FastEmbedEmbedder:
    def __init__(self, model: str, cache_dir: str | None) -> None:
        from fastembed import TextEmbedding

        self.name = model.split("/")[-1]
        self._model = TextEmbedding(model, cache_dir=cache_dir, threads=2, enable_cpu_mem_arena=False)  # ~100 MB less resident memory
        self._lock = threading.Lock()

    def embed(self, texts: list[str]) -> list[list[float]]:
        with self._lock:  # ONNX session is not re-entrant-friendly across many threads
            out = list(self._model.embed(texts, batch_size=32))
        res = []
        for v in out:
            n = float(np.linalg.norm(v))
            res.append((v / n).tolist() if n > 0 else v.tolist())
        return res


_instance: Embedder | None = None
_init_lock = threading.Lock()


def get_embedder() -> Embedder:
    global _instance
    if _instance is None:
        with _init_lock:
            if _instance is None:
                s = get_settings()
                _instance = FastEmbedEmbedder(s.embedding_model, s.embedding_cache_dir) if s.embedder == "fastembed" else HashingEmbedder()
    return _instance


def cosine(a: list[float], b: list[float]) -> float:
    return float(sum(x * y for x, y in zip(a, b, strict=False)))


def score_floor() -> float:
    """Default relevance floor per embedder (cosine of normalised vectors)."""
    return 0.48 if get_settings().embedder == "fastembed" else 0.18


__all__ = ["Embedder", "cosine", "get_embedder", "math", "score_floor", "tokenize"]
