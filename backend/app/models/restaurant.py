from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, false, func, text, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, created_at, updated_at, uuid_pk


class Restaurant(Base):
    __tablename__ = "restaurants"
    __table_args__ = (
        Index(
            "ix_restaurants_name_trgm",
            "name",
            postgresql_using="gin",
            postgresql_ops={"name": "gin_trgm_ops"},
        ),
        Index("ix_restaurants_cuisine", func.lower(text("cuisine"))),
    )

    id: Mapped[UUID] = uuid_pk()
    name: Mapped[str] = mapped_column(String(120))
    cuisine: Mapped[str] = mapped_column(String(60))
    description: Mapped[str] = mapped_column(String(500), server_default="")
    image_url: Mapped[str | None] = mapped_column(String(500))  # cover photo
    is_active: Mapped[bool] = mapped_column(server_default=true())  # admin flag
    accepting_orders: Mapped[bool] = mapped_column(server_default=false())  # manager flag
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()

    @property
    def can_order(self) -> bool:
        return self.is_active and self.accepting_orders


class RestaurantManager(Base):
    __tablename__ = "restaurant_managers"

    # PK on user_id: a manager belongs to exactly one restaurant (A3)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    restaurant_id: Mapped[UUID] = mapped_column(ForeignKey("restaurants.id"), index=True)
    assigned_at: Mapped[datetime] = created_at()
    assigned_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))

    restaurant: Mapped[Restaurant] = relationship(lazy="raise")


class Dish(Base):
    __tablename__ = "dishes"
    __table_args__ = (
        CheckConstraint("price_minor > 0 AND price_minor <= 10000000", name="price_range"),
        Index("ix_dishes_menu", "restaurant_id", postgresql_where=text("deleted_at IS NULL")),
        Index(
            "ux_dishes_name",
            "restaurant_id",
            func.lower(text("name")),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[UUID] = uuid_pk()
    restaurant_id: Mapped[UUID] = mapped_column(ForeignKey("restaurants.id"))
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(500), server_default="")
    price_minor: Mapped[int]
    image_url: Mapped[str | None] = mapped_column(String(500))
    is_available: Mapped[bool] = mapped_column(server_default=true())
    deleted_at: Mapped[datetime | None]  # soft delete (A8)
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()
