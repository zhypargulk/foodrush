from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.api.v1.params import StatusFilter
from app.domain.roles import UserRole
from app.schemas.admin import (
    AdminRestaurantCreate,
    AdminRestaurantOut,
    AdminRestaurantUpdate,
    AdminUserCreate,
    AdminUserOut,
    AdminUserUpdate,
)
from app.schemas.common import Page
from app.schemas.order import StaffOrderOut
from app.security.deps import AdminUser, SessionDep
from app.services.admin_service import AdminService

# ADMIN only (section 9.7)
router = APIRouter(prefix="/admin", tags=["admin"])


def get_service(session: SessionDep, admin: AdminUser) -> AdminService:
    return AdminService(session, admin)


Service = Annotated[AdminService, Depends(get_service)]
PageNumber = Annotated[int, Query(ge=1)]
PageSize = Annotated[int, Query(ge=1, le=100)]


@router.get("/restaurants")
async def list_restaurants(
    service: Service,
    q: Annotated[str | None, Query(max_length=120)] = None,
    is_active: bool | None = None,
    page: PageNumber = 1,
    page_size: PageSize = 20,
) -> Page[AdminRestaurantOut]:
    return await service.list_restaurants(q.strip() if q else None, is_active, page, page_size)


@router.post("/restaurants", status_code=status.HTTP_201_CREATED)
async def create_restaurant(data: AdminRestaurantCreate, service: Service) -> AdminRestaurantOut:
    return await service.create_restaurant(data)


@router.patch("/restaurants/{restaurant_id}")
async def update_restaurant(
    restaurant_id: UUID, data: AdminRestaurantUpdate, service: Service
) -> AdminRestaurantOut:
    return await service.update_restaurant(restaurant_id, data)


@router.put(
    "/restaurants/{restaurant_id}/managers/{user_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def assign_manager(restaurant_id: UUID, user_id: UUID, service: Service) -> None:
    await service.assign_manager(restaurant_id, user_id)


@router.delete(
    "/restaurants/{restaurant_id}/managers/{user_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def unassign_manager(restaurant_id: UUID, user_id: UUID, service: Service) -> None:
    await service.unassign_manager(restaurant_id, user_id)


@router.get("/users")
async def list_users(
    service: Service,
    q: Annotated[str | None, Query(max_length=254, description="Email или имя")] = None,
    role: UserRole | None = None,
    page: PageNumber = 1,
    page_size: PageSize = 20,
) -> Page[AdminUserOut]:
    return await service.list_users(q.strip() if q else None, role, page, page_size)


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(data: AdminUserCreate, service: Service) -> AdminUserOut:
    return await service.create_user(data)


@router.patch("/users/{user_id}")
async def update_user(user_id: UUID, data: AdminUserUpdate, service: Service) -> AdminUserOut:
    return await service.set_user_active(user_id, data.is_active)


@router.get("/orders")
async def list_orders(
    service: Service,
    statuses: StatusFilter,
    restaurant_id: UUID | None = None,
    page: PageNumber = 1,
    page_size: PageSize = 20,
) -> Page[StaffOrderOut]:
    return await service.list_orders(restaurant_id, statuses, page, page_size)
