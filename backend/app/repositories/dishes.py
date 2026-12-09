from uuid import UUID

from sqlalchemy import delete, exists, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Cart, CartItem, Dish, Restaurant


async def get_for_restaurant(
    session: AsyncSession, dish_id: UUID, restaurant_id: UUID
) -> Dish | None:
    """Ownership is part of the query: a foreign or deleted dish is simply not found (8.4)."""
    return await session.scalar(
        select(Dish)
        .where(
            Dish.id == dish_id,
            Dish.restaurant_id == restaurant_id,
            Dish.deleted_at.is_(None),
        )
        .with_for_update()
    )


async def name_taken(
    session: AsyncSession, restaurant_id: UUID, name: str, exclude_id: UUID | None = None
) -> bool:
    query = select(Dish.id).where(
        Dish.restaurant_id == restaurant_id,
        func.lower(Dish.name) == name.lower(),
        Dish.deleted_at.is_(None),
    )
    if exclude_id is not None:
        query = query.where(Dish.id != exclude_id)
    return await session.scalar(query) is not None


async def remove_from_carts(session: AsyncSession, dish_id: UUID, restaurant_id: UUID) -> None:
    """A deleted dish leaves every cart (A8); carts left empty lose their restaurant."""
    await session.execute(delete(CartItem).where(CartItem.dish_id == dish_id))
    await session.execute(
        update(Cart)
        .where(
            Cart.restaurant_id == restaurant_id,
            ~exists().where(CartItem.user_id == Cart.user_id),
        )
        .values(restaurant_id=None)
    )


async def get_orderable(session: AsyncSession, dish_id: UUID) -> tuple[Dish, Restaurant] | None:
    """A dish customers can see: not deleted, in an active restaurant (10.1, step 2)."""
    row = (
        await session.execute(
            select(Dish, Restaurant)
            .join(Restaurant, Restaurant.id == Dish.restaurant_id)
            .where(Dish.id == dish_id, Dish.deleted_at.is_(None), Restaurant.is_active.is_(True))
        )
    ).first()
    return (row[0], row[1]) if row else None
