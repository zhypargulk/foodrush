from datetime import datetime
from uuid import UUID

from sqlalchemy import CHAR, Enum, ForeignKey, String, Text, true
from sqlalchemy.dialects.postgresql import CITEXT
from typing import TYPE_CHECKING

from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.domain.roles import UserRole
from app.models.base import Base, created_at, updated_at, uuid_pk

if TYPE_CHECKING:
    from app.models.restaurant import RestaurantManager


class User(Base):
    __tablename__ = "users"

    id: Mapped[UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(CITEXT, unique=True)
    password_hash: Mapped[str] = mapped_column(Text)
    full_name: Mapped[str] = mapped_column(String(100))
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role"), server_default=UserRole.CUSTOMER.value
    )
    phone: Mapped[str | None] = mapped_column(String(20))
    default_address: Mapped[str | None] = mapped_column(String(300))
    is_active: Mapped[bool] = mapped_column(server_default=true())
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()

    # Loaded explicitly by repositories/users.py; lazy="raise" catches accidental async lazy loads
    manager_link: Mapped["RestaurantManager | None"] = relationship(
        foreign_keys="RestaurantManager.user_id", lazy="raise", viewonly=True
    )

    @property
    def restaurant_id(self) -> UUID | None:
        """Restaurant of a MANAGER (A3), None for other roles."""
        return self.manager_link.restaurant_id if self.manager_link else None


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[UUID] = uuid_pk()
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(CHAR(64), unique=True)  # SHA-256 hex
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
