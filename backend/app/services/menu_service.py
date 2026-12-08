from collections.abc import Sequence
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import DishNameTaken, DishNotFound, RestaurantInactive, RestaurantNotFound
from app.models import Dish, Restaurant
from app.repositories import dishes as dishes_repo
from app.repositories import restaurants as restaurants_repo
from app.schemas.catalog import DishOut, RestaurantCard
from app.schemas.manager import DishCreate, DishUpdate, ManagerRestaurant, RestaurantUpdate


class MenuService:
    """FR-7: a manager edits the profile and menu of their own restaurant only.

    Every method takes the manager's restaurant_id and filters by it, so another restaurant's
    dish is reported as not found. Each write is one transaction and commits on success.
    """

    def __init__(self, session: AsyncSession, restaurant_id: UUID) -> None:
        self.session = session
        self.restaurant_id = restaurant_id

    async def get_restaurant(self) -> ManagerRestaurant:
        restaurant = await restaurants_repo.get_by_id(self.session, self.restaurant_id)
        if restaurant is None:
            raise RestaurantNotFound()
        return await self._restaurant_out(restaurant)

    async def update_restaurant(self, data: RestaurantUpdate) -> ManagerRestaurant:
        # Row lock: an admin deactivating the restaurant at the same moment waits for us or wins
        restaurant = await restaurants_repo.get_for_update(self.session, self.restaurant_id)
        if restaurant is None:
            raise RestaurantNotFound()
        if data.accepting_orders and not restaurant.is_active:
            raise RestaurantInactive()
        for field in data.model_fields_set:
            setattr(restaurant, field, getattr(data, field))
        await self.session.commit()
        await self.session.refresh(restaurant)
        return await self._restaurant_out(restaurant)

    async def list_dishes(self) -> Sequence[Dish]:
        return await restaurants_repo.list_menu(self.session, self.restaurant_id)

    async def create_dish(self, data: DishCreate) -> Dish:
        if await dishes_repo.name_taken(self.session, self.restaurant_id, data.name):
            raise DishNameTaken()
        dish = Dish(restaurant_id=self.restaurant_id, **data.model_dump())
        self.session.add(dish)
        await self._commit_unique_name()
        await self.session.refresh(dish)
        return dish

    async def update_dish(self, dish_id: UUID, data: DishUpdate) -> Dish:
        dish = await self._get_dish(dish_id)
        if data.name is not None and await dishes_repo.name_taken(
            self.session, self.restaurant_id, data.name, exclude_id=dish.id
        ):
            raise DishNameTaken()
        # Price changes affect carts only; orders keep their own snapshot (scenario B)
        for field in data.model_fields_set:
            setattr(dish, field, getattr(data, field))
        await self._commit_unique_name()
        await self.session.refresh(dish)
        return dish

    async def delete_dish(self, dish_id: UUID) -> None:
        dish = await self._get_dish(dish_id)
        dish.deleted_at = datetime.now(UTC)
        await dishes_repo.remove_from_carts(self.session, dish.id, self.restaurant_id)
        await self.session.commit()

    async def _get_dish(self, dish_id: UUID) -> Dish:
        dish = await dishes_repo.get_for_restaurant(self.session, dish_id, self.restaurant_id)
        if dish is None:
            raise DishNotFound()
        return dish

    async def _commit_unique_name(self) -> None:
        try:
            await self.session.commit()
        except (
            IntegrityError
        ) as exc:  # concurrent create/rename with the same name (ux_dishes_name)
            await self.session.rollback()
            raise DishNameTaken() from exc

    async def _restaurant_out(self, restaurant: Restaurant) -> ManagerRestaurant:
        menu = await restaurants_repo.list_menu(self.session, restaurant.id)
        return ManagerRestaurant(
            **RestaurantCard.model_validate(restaurant).model_dump(),
            is_active=restaurant.is_active,
            menu=[DishOut.model_validate(d) for d in menu],
        )
