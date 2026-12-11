from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from app.domain.roles import UserRole
from app.models import Restaurant, User
from app.schemas.auth import RegisterIn
from app.schemas.common import (
    Cuisine,
    Description,
    ImageUrl,
    InputModel,
    PatchModel,
    RestaurantName,
)
from app.schemas.user import RestaurantRef


class AdminRestaurantCreate(InputModel):
    name: RestaurantName
    cuisine: Cuisine
    description: Description = ""
    image_url: ImageUrl | None = None


class AdminRestaurantUpdate(PatchModel):
    nullable = frozenset({"image_url"})

    name: RestaurantName | None = None
    cuisine: Cuisine | None = None
    description: Description | None = None
    image_url: ImageUrl | None = None
    is_active: bool | None = None


class ManagerRef(BaseModel):
    id: UUID
    full_name: str
    email: str


class AdminRestaurantOut(BaseModel):
    id: UUID
    name: str
    cuisine: str
    description: str
    image_url: str | None
    is_active: bool
    accepting_orders: bool
    managers: list[ManagerRef]
    created_at: datetime

    @classmethod
    def build(cls, restaurant: Restaurant, managers: list[User]) -> "AdminRestaurantOut":
        return cls(
            id=restaurant.id,
            name=restaurant.name,
            cuisine=restaurant.cuisine,
            description=restaurant.description,
            image_url=restaurant.image_url,
            is_active=restaurant.is_active,
            accepting_orders=restaurant.accepting_orders,
            managers=[ManagerRef(id=m.id, full_name=m.full_name, email=m.email) for m in managers],
            created_at=restaurant.created_at,
        )


class AdminUserCreate(RegisterIn):
    """A4: the admin creates managers (and customers); never another admin."""

    role: Literal[UserRole.CUSTOMER, UserRole.MANAGER] = UserRole.CUSTOMER


class AdminUserUpdate(InputModel):
    is_active: bool


class AdminUserOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    role: UserRole
    is_active: bool
    phone: str | None
    restaurant: RestaurantRef | None
    created_at: datetime

    @classmethod
    def from_user(cls, user: User) -> "AdminUserOut":
        link = user.manager_link
        return cls(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            is_active=user.is_active,
            phone=user.phone,
            restaurant=RestaurantRef(id=link.restaurant.id, name=link.restaurant.name)
            if link
            else None,
            created_at=user.created_at,
        )
