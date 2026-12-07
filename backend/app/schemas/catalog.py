from uuid import UUID

from pydantic import BaseModel, ConfigDict


class RestaurantCard(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    cuisine: str
    description: str
    accepting_orders: bool


class DishOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    description: str
    price_minor: int
    is_available: bool


class RestaurantDetail(RestaurantCard):
    menu: list[DishOut]
