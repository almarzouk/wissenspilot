"""Original files on local disk (a Docker volume in production), addressed by opaque keys."""

import uuid
from pathlib import Path

from app.core.config import get_settings


def _root() -> Path:
    p = Path(get_settings().storage_dir).resolve()
    p.mkdir(parents=True, exist_ok=True)
    return p


def save(tenant_id: uuid.UUID, document_id: uuid.UUID, version: int, data: bytes, ext: str) -> str:
    key = f"{tenant_id}/{document_id}/v{version}{ext}"
    path = _root() / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return key


def load(key: str) -> bytes:
    path = (_root() / key).resolve()
    if not str(path).startswith(str(_root())):
        raise ValueError("invalid storage key")
    return path.read_bytes()


def delete_document(tenant_id: uuid.UUID, document_id: uuid.UUID) -> None:
    folder = _root() / str(tenant_id) / str(document_id)
    if folder.exists():
        for f in folder.iterdir():
            f.unlink()
        folder.rmdir()
