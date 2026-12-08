from app.schemas.catalog import RestaurantDetail
from app.schemas.common import (
    Cuisine,
    Description,
    DishName,
    InputModel,
    PatchModel,
    PriceMinor,
)


class ManagerRestaurant(RestaurantDetail):
    """RestaurantDetail plus the admin flag, so the manager sees why orders can't be enabled."""

    is_active: bool


class RestaurantUpdate(PatchModel):
    """The name is set by the admin; the manager edits the rest (9.6)."""

    description: Description | None = None
    cuisine: Cuisine | None = None
    accepting_orders: bool | None = None


class DishCreate(InputModel):
    name: DishName
    description: Description = ""
    price_minor: PriceMinor
    is_available: bool = True


class DishUpdate(PatchModel):
    name: DishName | None = None
    description: Description | None = None
    price_minor: PriceMinor | None = None
    is_available: bool | None = None
