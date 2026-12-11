from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from app.schemas.common import InputModel, Quantity


class CartItemAdd(InputModel):
    dish_id: UUID
    quantity: Quantity = 1
    replace_cart: bool = False  # confirmed in the "switch restaurant" dialog (scenario C)


class CartItemUpdate(InputModel):
    quantity: Quantity


class CartRestaurant(BaseModel):
    id: UUID
    name: str
    can_order: bool


class CartItemOut(BaseModel):
    dish_id: UUID
    name: str
    image_url: str | None
    unit_price_minor: int
    quantity: int
    line_total_minor: int
    is_available: bool


class CartProblem(BaseModel):
    code: Literal["CART_EMPTY", "RESTAURANT_NOT_ACCEPTING", "DISH_UNAVAILABLE"]
    dish_id: UUID | None = None


class CartOut(BaseModel):
    """Always priced from the current menu: the cart stores no prices (A2)."""

    restaurant: CartRestaurant | None
    items: list[CartItemOut]
    total_minor: int
    currency: str = "CZK"
    can_checkout: bool
    problems: list[CartProblem]
