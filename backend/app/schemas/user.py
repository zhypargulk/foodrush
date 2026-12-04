from datetime import datetime
from typing import Self
from uuid import UUID

from pydantic import BaseModel, model_validator

from app.domain.roles import UserRole
from app.models import User
from app.schemas.common import Address, FullName, InputModel, Phone


class RestaurantRef(BaseModel):
    id: UUID
    name: str


class UserOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    role: UserRole
    phone: str | None
    default_address: str | None
    restaurant: RestaurantRef | None  # only for MANAGER
    created_at: datetime

    @classmethod
    def from_user(cls, user: User) -> "UserOut":
        link = user.manager_link
        return cls(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            phone=user.phone,
            default_address=user.default_address,
            restaurant=RestaurantRef(id=link.restaurant.id, name=link.restaurant.name)
            if link
            else None,
            created_at=user.created_at,
        )


class MeUpdate(InputModel):
    """PATCH /me: omitted fields stay unchanged; phone and address may be cleared with null."""

    full_name: FullName | None = None
    phone: Phone | None = None
    default_address: Address | None = None

    @model_validator(mode="after")
    def full_name_not_null(self) -> Self:
        if "full_name" in self.model_fields_set and self.full_name is None:
            raise ValueError("Имя не может быть пустым")
        return self
