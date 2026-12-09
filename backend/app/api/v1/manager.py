from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.api.v1.params import StatusFilter
from app.schemas.catalog import DishOut
from app.schemas.common import Page
from app.schemas.manager import DishCreate, DishUpdate, ManagerRestaurant, RestaurantUpdate
from app.schemas.order import OrderScope, StaffOrderOut, StatusChange
from app.security.deps import ManagerRestaurantId, ManagerUser, SessionDep
from app.services.menu_service import MenuService
from app.services.processing_service import ProcessingService

# MANAGER only (checked by ManagerRestaurantId); paths never carry the restaurant id (9.6)
router = APIRouter(prefix="/manager", tags=["manager"])


def get_menu_service(session: SessionDep, restaurant_id: ManagerRestaurantId) -> MenuService:
    return MenuService(session, restaurant_id)


Menu = Annotated[MenuService, Depends(get_menu_service)]


def get_processing_service(
    session: SessionDep, user: ManagerUser, restaurant_id: ManagerRestaurantId
) -> ProcessingService:
    return ProcessingService(session, user, restaurant_id)


Processing = Annotated[ProcessingService, Depends(get_processing_service)]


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


@router.get("/orders")
async def list_orders(
    service: Processing,
    statuses: StatusFilter,
    scope: OrderScope = OrderScope.ACTIVE,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 50,
) -> Page[StaffOrderOut]:
    return await service.board(scope, statuses, page, page_size)


@router.get("/orders/{order_id}")
async def get_order(order_id: UUID, service: Processing) -> StaffOrderOut:
    return await service.get(order_id)


@router.post("/orders/{order_id}/status")
async def change_status(order_id: UUID, data: StatusChange, service: Processing) -> StaffOrderOut:
    return await service.change_status(order_id, data)
