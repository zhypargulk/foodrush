from datetime import datetime
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, Field

from app.domain.order_state import Actor, OrderStatus, next_actions
from app.models import Order
from app.schemas.common import Address, InputModel, Phone, Reason


class OrderCreate(InputModel):
    delivery_address: Address
    contact_phone: Phone
    # The total the customer saw; a different current total means PRICE_CHANGED (10.2)
    expected_total_minor: int = Field(strict=True, ge=1)


class StatusChange(InputModel):
    """Manager's transition; expected_version is the version the board showed (12.1)."""

    status: OrderStatus
    reason: Reason | None = None
    expected_version: int = Field(strict=True, ge=1)


class OrderCancel(InputModel):
    reason: Reason | None = None


class OrderScope(StrEnum):
    ACTIVE = "active"
    PAST = "past"


class OrderRestaurant(BaseModel):
    id: UUID
    name: str  # snapshot taken at checkout


class OrderItemOut(BaseModel):
    dish_name: str
    unit_price_minor: int
    quantity: int
    line_total_minor: int


class OrderEvent(BaseModel):
    status: OrderStatus
    at: datetime
    reason: str | None


class OrderSummary(BaseModel):
    """Everything FR-6 asks of the history: restaurant, number, date, items, total, address."""

    id: UUID
    order_number: str
    restaurant: OrderRestaurant
    status: OrderStatus
    items: list[OrderItemOut]
    total_minor: int
    currency: str
    delivery_address: str
    contact_phone: str
    status_reason: str | None
    version: int
    created_at: datetime

    @classmethod
    def summary_fields(cls, order: Order) -> dict[str, object]:
        """Reads only the snapshot in orders/order_items, never the current menu (6.3)."""
        return {
            "id": order.id,
            "order_number": order.order_number,
            "restaurant": OrderRestaurant(id=order.restaurant_id, name=order.restaurant_name),
            "status": order.status,
            "items": [
                OrderItemOut(
                    dish_name=i.dish_name,
                    unit_price_minor=i.unit_price_minor,
                    quantity=i.quantity,
                    line_total_minor=i.line_total_minor,
                )
                for i in order.items
            ],
            "total_minor": order.total_minor,
            "currency": order.currency,
            "delivery_address": order.delivery_address,
            "contact_phone": order.contact_phone,
            "status_reason": order.status_reason,
            "version": order.version,
            "created_at": order.created_at,
        }

    @classmethod
    def from_order(cls, order: Order) -> "OrderSummary":
        return cls.model_validate(cls.summary_fields(order))


class OrderOut(OrderSummary):
    history: list[OrderEvent]
    allowed_actions: list[OrderStatus]

    @classmethod
    def for_actor(cls, order: Order, actor: Actor) -> "OrderOut":
        return cls.model_validate(
            {
                **cls.summary_fields(order),
                "history": [
                    OrderEvent(status=e.to_status, at=e.created_at, reason=e.reason)
                    for e in order.events
                ],
                "allowed_actions": next_actions(order.status, actor),
            }
        )


class StaffOrderOut(OrderOut):
    """The manager board and the admin view also show who ordered."""

    customer_name: str

    @classmethod
    def for_staff(cls, order: Order, actor: Actor | None) -> "StaffOrderOut":
        """actor=None is the read-only admin view: no actions offered."""
        base = OrderOut.for_actor(order, actor or Actor.MANAGER).model_dump()
        if actor is None:
            base["allowed_actions"] = []
        return cls.model_validate({**base, "customer_name": order.customer.full_name})
