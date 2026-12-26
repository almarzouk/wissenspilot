"""Calendar days in Berlin, so that every chart and figure cuts the same period at the same midnight."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import ColumnElement, func, literal_column

BERLIN = ZoneInfo("Europe/Berlin")


def local(column: object) -> ColumnElement[datetime]:
    """Berlin wall-clock time; the zone is a literal so that SELECT and GROUP BY stay the same expression."""
    return func.timezone(literal_column("'Europe/Berlin'"), column)


def window(days: int) -> tuple[list[date], datetime]:
    """The last `days` calendar days including today, and the moment the first one began."""
    today = datetime.now(BERLIN).date()
    span = [today - timedelta(days=i) for i in range(days - 1, -1, -1)]
    return span, datetime.combine(span[0], time.min, BERLIN)
