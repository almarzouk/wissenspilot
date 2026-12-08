import uuid
from typing import Any

from fastapi import Request
from sqlalchemy.orm import Session

from app.core.deps import Principal, client_ip, mask_ip
from app.models import AuditEvent


def audit(
    db: Session,
    action: str,
    *,
    principal: Principal | None = None,
    tenant_id: uuid.UUID | None = None,
    target_type: str = "",
    target_id: object = "",
    target_label: str = "",
    details: dict[str, Any] | None = None,
    request: Request | None = None,
) -> None:
    """Append an audit event. Committed together with the change it describes."""
    db.add(
        AuditEvent(
            tenant_id=tenant_id or (principal.tenant_id if principal else None),
            actor_id=principal.id if principal else None,
            actor_label=principal.user.full_name if principal else "System",
            action=action,
            target_type=target_type,
            target_id=str(target_id) if target_id else "",
            target_label=target_label[:300],
            details=details or {},
            ip_masked=mask_ip(client_ip(request)) if request else "",
        )
    )
