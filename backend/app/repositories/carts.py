from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Cart, CartItem, Dish, Restaurant


async def lock(session: AsyncSession, user_id: UUID) -> Cart:
    """Creates the cart if needed and locks its row: every cart change starts here (12.4)."""
    await session.execute(insert(Cart).values(user_id=user_id).on_conflict_do_nothing())
    cart = await session.scalar(
        select(Cart)
        .where(Cart.user_id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert cart is not None
    return cart


async def get_restaurant(session: AsyncSession, user_id: UUID) -> Restaurant | None:
    return await session.scalar(
        select(Restaurant)
        .join(Cart, Cart.restaurant_id == Restaurant.id)
        .where(Cart.user_id == user_id)
    )


async def list_lines(session: AsyncSession, user_id: UUID) -> list[tuple[CartItem, Dish]]:
    rows = await session.execute(
        select(CartItem, Dish)
        .join(Dish, Dish.id == CartItem.dish_id)
        .where(CartItem.user_id == user_id)
        .order_by(CartItem.added_at, Dish.name)
        .execution_options(populate_existing=True)
    )
    return [(item, dish) for item, dish in rows]


async def get_item(session: AsyncSession, user_id: UUID, dish_id: UUID) -> CartItem | None:
    return await session.get(CartItem, (user_id, dish_id), populate_existing=True)


async def count_items(session: AsyncSession, user_id: UUID) -> int:
    count = await session.scalar(
        select(func.count()).select_from(CartItem).where(CartItem.user_id == user_id)
    )
    return count or 0


async def clear(session: AsyncSession, cart: Cart) -> None:
    await session.execute(delete(CartItem).where(CartItem.user_id == cart.user_id))
    cart.restaurant_id = None
