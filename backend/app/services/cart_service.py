from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import (
    CartItemNotFound,
    CartRestaurantConflict,
    DishNotFound,
    DishUnavailable,
    QuantityOutOfRange,
)
from app.domain.pricing import calculate_total, line_total
from app.models import CartItem, User
from app.repositories import carts as carts_repo
from app.repositories import dishes as dishes_repo
from app.schemas.cart import CartItemAdd, CartItemOut, CartOut, CartProblem, CartRestaurant

MAX_QUANTITY = 50
MAX_CART_LINES = 50  # A13


class CartService:
    """FR-3: one server-side cart per customer, from one restaurant at a time (section 10.1).

    Every change locks the cart row first, so two tabs can't break the one-restaurant rule.
    Each method commits and returns the whole fresh cart.
    """

    def __init__(self, session: AsyncSession, user: User) -> None:
        self.session = session
        self.user_id = user.id

    async def get(self) -> CartOut:
        restaurant = await carts_repo.get_restaurant(self.session, self.user_id)
        lines = await carts_repo.list_lines(self.session, self.user_id)

        items = [
            CartItemOut(
                dish_id=dish.id,
                name=dish.name,
                image_url=dish.image_url,
                unit_price_minor=dish.price_minor,
                quantity=item.quantity,
                line_total_minor=line_total(dish.price_minor, item.quantity),
                is_available=dish.is_available and dish.deleted_at is None,
            )
            for item, dish in lines
        ]
        problems: list[CartProblem] = []
        if not items:
            problems.append(CartProblem(code="CART_EMPTY"))
        if restaurant is not None and items and not restaurant.can_order:
            problems.append(CartProblem(code="RESTAURANT_NOT_ACCEPTING"))
        problems += [
            CartProblem(code="DISH_UNAVAILABLE", dish_id=i.dish_id)
            for i in items
            if not i.is_available
        ]
        return CartOut(
            restaurant=CartRestaurant(
                id=restaurant.id, name=restaurant.name, can_order=restaurant.can_order
            )
            if restaurant is not None and items
            else None,
            items=items,
            total_minor=calculate_total(items),
            can_checkout=not problems,
            problems=problems,
        )

    async def add_item(self, data: CartItemAdd) -> CartOut:
        found = await dishes_repo.get_orderable(self.session, data.dish_id)
        if found is None:
            raise DishNotFound()
        dish, restaurant = found
        if not dish.is_available:
            raise DishUnavailable(details={"dish_ids": [str(dish.id)]})

        cart = await carts_repo.lock(self.session, self.user_id)
        lines = await carts_repo.count_items(self.session, self.user_id)
        if lines and cart.restaurant_id != restaurant.id:
            if not data.replace_cart:
                current = await carts_repo.get_restaurant(self.session, self.user_id)
                assert current is not None
                raise CartRestaurantConflict(
                    details={"current_restaurant": {"id": str(current.id), "name": current.name}}
                )
            await carts_repo.clear(self.session, cart)
            lines = 0

        item = await carts_repo.get_item(self.session, self.user_id, dish.id)
        if item is None:
            if lines >= MAX_CART_LINES:
                raise QuantityOutOfRange(message="В корзине может быть не больше 50 разных блюд")
            self.session.add(
                CartItem(user_id=self.user_id, dish_id=dish.id, quantity=data.quantity)
            )
        else:
            if item.quantity + data.quantity > MAX_QUANTITY:
                raise QuantityOutOfRange(details={"quantity_in_cart": item.quantity})
            item.quantity += data.quantity
        cart.restaurant_id = restaurant.id
        await self.session.commit()
        return await self.get()

    async def update_item(self, dish_id: UUID, quantity: int) -> CartOut:
        await carts_repo.lock(self.session, self.user_id)
        item = await carts_repo.get_item(self.session, self.user_id, dish_id)
        if item is None:
            raise CartItemNotFound()
        item.quantity = quantity
        await self.session.commit()
        return await self.get()

    async def remove_item(self, dish_id: UUID) -> CartOut:
        cart = await carts_repo.lock(self.session, self.user_id)
        item = await carts_repo.get_item(self.session, self.user_id, dish_id)
        if item is None:
            raise CartItemNotFound()
        await self.session.delete(item)
        await self.session.flush()
        if await carts_repo.count_items(self.session, self.user_id) == 0:
            cart.restaurant_id = None  # removing the last line empties the cart (10.1, step 6)
        await self.session.commit()
        return await self.get()

    async def clear(self) -> None:
        cart = await carts_repo.lock(self.session, self.user_id)
        await carts_repo.clear(self.session, cart)
        await self.session.commit()
