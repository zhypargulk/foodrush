from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.schemas.cart import CartItemAdd, CartItemUpdate, CartOut
from app.security.deps import CustomerUser, SessionDep
from app.services.cart_service import CartService

# CUSTOMER only (section 9.4)
router = APIRouter(prefix="/cart", tags=["cart"])


def get_service(session: SessionDep, user: CustomerUser) -> CartService:
    return CartService(session, user)


Service = Annotated[CartService, Depends(get_service)]


@router.get("")
async def get_cart(service: Service) -> CartOut:
    return await service.get()


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def clear_cart(service: Service) -> None:
    await service.clear()


@router.post("/items")
async def add_item(data: CartItemAdd, service: Service) -> CartOut:
    return await service.add_item(data)


@router.patch("/items/{dish_id}")
async def update_item(dish_id: UUID, data: CartItemUpdate, service: Service) -> CartOut:
    return await service.update_item(dish_id, data.quantity)


@router.delete("/items/{dish_id}")
async def remove_item(dish_id: UUID, service: Service) -> CartOut:
    return await service.remove_item(dish_id)
