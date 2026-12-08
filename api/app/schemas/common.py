import uuid
from datetime import datetime
from typing import Any, Generic, TypeVar

from fastapi import Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.orm import Session

T = TypeVar("T")


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    page: int
    per_page: int
    total: int


class PageParams:
    def __init__(
        self,
        page: int = Query(1, ge=1, le=10_000),
        per_page: int = Query(25, ge=1, le=100),
        q: str | None = Query(None, max_length=200),
    ) -> None:
        self.page = page
        self.per_page = per_page
        self.q = q.strip() if q else None


def paginate(db: Session, stmt: Any, p: PageParams, mapper: Any = None) -> dict[str, Any]:
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.execute(stmt.limit(p.per_page).offset((p.page - 1) * p.per_page)).unique().all()
    items = [mapper(r) if mapper else r[0] for r in rows]
    return {"items": items, "page": p.page, "per_page": p.per_page, "total": total}


class Ok(BaseModel):
    ok: bool = True


class UserRef(ORM):
    id: uuid.UUID
    first_name: str
    last_name: str


class Stamp(ORM):
    created_at: datetime
