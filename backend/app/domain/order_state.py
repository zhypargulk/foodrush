"""Order lifecycle (section 7): the only place that decides which status changes are allowed."""

from enum import StrEnum

from app.domain.errors import ForbiddenTransition, InvalidStatusTransition


class OrderStatus(StrEnum):
    PLACED = "PLACED"
    ACCEPTED = "ACCEPTED"
    PREPARING = "PREPARING"
    READY = "READY"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    REJECTED = "REJECTED"


class Actor(StrEnum):
    CUSTOMER = "CUSTOMER"
    MANAGER = "MANAGER"


TRANSITIONS: dict[tuple[OrderStatus, OrderStatus], Actor] = {
    (OrderStatus.PLACED, OrderStatus.ACCEPTED): Actor.MANAGER,
    (OrderStatus.PLACED, OrderStatus.REJECTED): Actor.MANAGER,
    (OrderStatus.PLACED, OrderStatus.CANCELLED): Actor.CUSTOMER,
    (OrderStatus.ACCEPTED, OrderStatus.PREPARING): Actor.MANAGER,
    (OrderStatus.PREPARING, OrderStatus.READY): Actor.MANAGER,
    (OrderStatus.READY, OrderStatus.COMPLETED): Actor.MANAGER,
}

TERMINAL = {OrderStatus.COMPLETED, OrderStatus.CANCELLED, OrderStatus.REJECTED}
ACTIVE = [s for s in OrderStatus if s not in TERMINAL]  # in lifecycle order
PAST = [s for s in OrderStatus if s in TERMINAL]


def next_actions(current: OrderStatus, actor: Actor) -> list[OrderStatus]:
    """Statuses this actor may move the order to; returned to clients as allowed_actions."""
    return [to for (frm, to), who in TRANSITIONS.items() if frm == current and who == actor]


def assert_transition(current: OrderStatus, target: OrderStatus, actor: Actor) -> None:
    allowed = TRANSITIONS.get((current, target))
    if allowed is None:
        raise InvalidStatusTransition(
            details={
                "from": current.value,
                "to": target.value,
                "allowed": [s.value for s in next_actions(current, actor)],
            }
        )
    if allowed != actor:
        raise ForbiddenTransition(details={"from": current.value, "to": target.value})
