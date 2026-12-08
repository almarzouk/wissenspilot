import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ConfigVersion

from .embedding import score_floor


def active_config(db: Session, tenant_id: uuid.UUID) -> ConfigVersion:
    cfg = db.scalar(
        select(ConfigVersion)
        .where(ConfigVersion.tenant_id == tenant_id, ConfigVersion.status == "active")
        .order_by(ConfigVersion.version.desc())
    )
    if cfg is None:
        cfg = ConfigVersion(tenant_id=tenant_id, version=1, status="active", min_score=score_floor(), note="Standard")
        db.add(cfg)
        db.flush()
    return cfg
