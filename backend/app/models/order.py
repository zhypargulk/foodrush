from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import (
    CHAR,
    BigInteger,
    CheckConstraint,
    Enum,
    ForeignKey,
    Index,
    Sequence,
    SmallInteger,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.domain.order_state import OrderStatus
from app.models.base import Base, created_at, updated_at, uuid_pk

if TYPE_CHECKING:
    from app.models.user import User

order_status_enum = Enum(OrderStatus, name="order_status")

# 'FR-' || lpad(nextval, 6, '0'); gaps after rollbacks are acceptable (12.3)
order_number_seq = Sequence("order_number_seq", metadata=Base.metadata)


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint("total_minor > 0", name="total_positive"),
        UniqueConstraint("customer_id", "idempotency_key", name="uq_orders_idempotency"),
        Index("ix_orders_customer", "customer_id", text("created_at DESC")),
        Index("ix_orders_restaurant", "restaurant_id", "status", text("created_at DESC")),
    )

    id: Mapped[UUID] = uuid_pk()
    order_number: Mapped[str] = mapped_column(String(20), unique=True)
    customer_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    restaurant_id: Mapped[UUID] = mapped_column(ForeignKey("restaurants.id"))
    status: Mapped[OrderStatus] = mapped_column(
        order_status_enum, server_default=OrderStatus.PLACED.value
    )
    total_minor: Mapped[int]
    currency: Mapped[str] = mapped_column(CHAR(3), server_default="CZK")
    # Snapshots taken at checkout (6.3)
    delivery_address: Mapped[str] = mapped_column(String(300))
    contact_phone: Mapped[str] = mapped_column(String(20))
    restaurant_name: Mapped[str] = mapped_column(String(120))
    payment_status: Mapped[str] = mapped_column(String(20), server_default="SIMULATED_PAID")
    status_reason: Mapped[str | None] = mapped_column(String(500))
    idempotency_key: Mapped[UUID]
    version: Mapped[int] = mapped_column(server_default="1")  # optimistic locking (12.1)
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()

    # Loaded explicitly where the customer's name is shown (manager board, admin)
    customer: Mapped["User"] = relationship(lazy="raise")
    items: Mapped[list["OrderItem"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )
    events: Mapped[list["OrderStatusEvent"]] = relationship(
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by=lambda: (OrderStatusEvent.created_at, OrderStatusEvent.id),
    )


class OrderItem(Base):
    __tablename__ = "order_items"
    __table_args__ = (
        CheckConstraint("unit_price_minor > 0", name="unit_price_positive"),
        CheckConstraint("quantity BETWEEN 1 AND 50", name="quantity_range"),
        CheckConstraint("line_total_minor = unit_price_minor * quantity", name="line_total"),
    )

    id: Mapped[UUID] = uuid_pk()
    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    dish_id: Mapped[UUID | None] = mapped_column(ForeignKey("dishes.id"))  # for reports only
    dish_name: Mapped[str] = mapped_column(String(120))
    unit_price_minor: Mapped[int]
    quantity: Mapped[int] = mapped_column(SmallInteger)
    line_total_minor: Mapped[int]


class OrderStatusEvent(Base):
    __tablename__ = "order_status_events"
    __table_args__ = (Index("ix_ose_order", "order_id", "created_at"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    from_status: Mapped[OrderStatus | None] = mapped_column(order_status_enum)  # NULL on creation
    to_status: Mapped[OrderStatus] = mapped_column(order_status_enum)
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    reason: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = created_at()
