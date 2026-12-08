"""Spending and usage limits. Exceeding a budget stops answer generation, never indexing."""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Budget, Message, ModelRoute, UsageRecord

from .llm import DEFAULT_MODEL


@dataclass
class BudgetState:
    month_cost_microcents: int
    monthly_limit_cents: int
    user_questions_today: int
    per_user_daily_questions: int

    @property
    def month_percent(self) -> float:
        if self.monthly_limit_cents <= 0:
            return 100.0
        return min(100.0, self.month_cost_microcents / (self.monthly_limit_cents * 100))


class BudgetExceeded(Exception):
    def __init__(self, code: str, message: str):
        self.code = code
        self.message = message


def budget_for(db: Session, tenant_id: uuid.UUID) -> Budget:
    b = db.scalar(select(Budget).where(Budget.tenant_id == tenant_id))
    if b is None:
        b = Budget(tenant_id=tenant_id)
        db.add(b)
        db.flush()
    return b


def month_start(today: date | None = None) -> date:
    d = today or datetime.now(UTC).date()
    return d.replace(day=1)


def state(db: Session, tenant_id: uuid.UUID, user_id: uuid.UUID | None = None) -> BudgetState:
    b = budget_for(db, tenant_id)
    cost = db.scalar(
        select(func.coalesce(func.sum(UsageRecord.cost_microcents), 0)).where(
            UsageRecord.tenant_id == tenant_id, UsageRecord.day >= month_start()
        )
    )
    today = datetime.now(UTC).date()
    questions = 0
    if user_id:
        questions = (
            db.scalar(
                select(func.count())
                .select_from(UsageRecord)
                .where(UsageRecord.user_id == user_id, UsageRecord.day == today, UsageRecord.task == "answer")
            )
            or 0
        )
    return BudgetState(int(cost or 0), b.monthly_limit_cents, questions, b.per_user_daily_questions)


def check(db: Session, tenant_id: uuid.UUID, user_id: uuid.UUID | None, is_demo: bool) -> None:
    s = get_settings()
    st = state(db, tenant_id, user_id)
    if st.month_cost_microcents >= st.monthly_limit_cents * 10000:
        raise BudgetExceeded(
            "budget_exhausted",
            "Das Monatsbudget Ihrer Organisation für KI-Antworten ist aufgebraucht. "
            "Die Suche in Dokumenten und die Indexierung laufen weiter. Bitte wenden Sie sich an die Administration.",
        )
    limit = min(st.per_user_daily_questions, s.demo_daily_questions) if is_demo else st.per_user_daily_questions
    if user_id and st.user_questions_today >= limit:
        raise BudgetExceeded(
            "daily_limit",
            f"Sie haben das Tageslimit von {limit} Fragen erreicht. Morgen geht es weiter.",
        )
    if s.effective_llm_provider == "openai":
        spent_today = db.scalar(
            select(func.coalesce(func.sum(UsageRecord.cost_microcents), 0)).where(
                UsageRecord.day == datetime.now(UTC).date(), UsageRecord.provider == "openai"
            )
        )
        if int(spent_today or 0) >= s.llm_daily_budget_cents * 10000:
            raise BudgetExceeded("global_cap", "Das tägliche Ausgabenlimit des Systems ist erreicht. Bitte morgen erneut versuchen.")


def routed_model(db: Session, tenant_id: uuid.UUID, task: str = "answer") -> str:
    r = db.scalar(select(ModelRoute).where(ModelRoute.tenant_id == tenant_id, ModelRoute.task == task))
    return r.model if r else DEFAULT_MODEL


__all__ = ["BudgetExceeded", "Message", "budget_for", "check", "routed_model", "state"]
