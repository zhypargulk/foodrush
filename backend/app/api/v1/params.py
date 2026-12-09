from typing import Annotated

from fastapi import Depends, Query

from app.domain.errors import InvalidInput
from app.domain.order_state import OrderStatus


def parse_statuses(
    status: Annotated[
        str | None, Query(description="Несколько статусов через запятую, например PLACED,READY")
    ] = None,
) -> list[OrderStatus] | None:
    if not status:
        return None
    try:
        return [OrderStatus(s.strip().upper()) for s in status.split(",") if s.strip()]
    except ValueError as exc:
        raise InvalidInput(details={"fields": {"status": "Неизвестный статус заказа"}}) from exc


StatusFilter = Annotated[list[OrderStatus] | None, Depends(parse_statuses)]
