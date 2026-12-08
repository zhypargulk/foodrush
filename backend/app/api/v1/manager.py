from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.schemas.catalog import DishOut
from app.schemas.manager import DishCreate, DishUpdate, ManagerRestaurant, RestaurantUpdate
from app.security.deps import ManagerRestaurantId, SessionDep
from app.services.menu_service import MenuService

# MANAGER only (checked by ManagerRestaurantId); paths never carry the restaurant id (9.6)
router = APIRouter(prefix="/manager", tags=["manager"])


def get_menu_service(session: SessionDep, restaurant_id: ManagerRestaurantId) -> MenuService:
    return MenuService(session, restaurant_id)


Menu = Annotated[MenuService, Depends(get_menu_service)]


@router.get("/restaurant")
async def get_restaurant(service: Menu) -> ManagerRestaurant:
    return await service.get_restaurant()


@router.patch("/restaurant")
async def update_restaurant(data: RestaurantUpdate, service: Menu) -> ManagerRestaurant:
    return await service.update_restaurant(data)


@router.get("/dishes")
async def list_dishes(service: Menu) -> list[DishOut]:
    return [DishOut.model_validate(d) for d in await service.list_dishes()]


@router.post("/dishes", status_code=status.HTTP_201_CREATED)
async def create_dish(data: DishCreate, service: Menu) -> DishOut:
    return DishOut.model_validate(await service.create_dish(data))


@router.patch("/dishes/{dish_id}")
async def update_dish(dish_id: UUID, data: DishUpdate, service: Menu) -> DishOut:
    return DishOut.model_validate(await service.update_dish(dish_id, data))


@router.delete("/dishes/{dish_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_dish(dish_id: UUID, service: Menu) -> None:
    await service.delete_dish(dish_id)
