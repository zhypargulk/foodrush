from datetime import UTC, datetime
from uuid import uuid4

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import Settings
from app.domain.order_state import TRANSITIONS
from app.domain.roles import UserRole
from app.models import (
    Cart,
    CartItem,
    Dish,
    Order,
    OrderItem,
    OrderStatusEvent,
    Restaurant,
    RestaurantManager,
    User,
    order_number_seq,
)
from app.seed import run_seed

EXPECTED_TABLES = {
    "users",
    "restaurants",
    "restaurant_managers",
    "dishes",
    "carts",
    "cart_items",
    "orders",
    "order_items",
    "order_status_events",
    "refresh_tokens",
}


async def make_user(session: AsyncSession, email: str = "a@example.com") -> User:
    user = User(email=email, full_name="Test", password_hash="x")
    session.add(user)
    await session.flush()
    return user


async def make_restaurant(session: AsyncSession) -> Restaurant:
    restaurant = Restaurant(name="R", cuisine="Test")
    session.add(restaurant)
    await session.flush()
    return restaurant


async def expect_integrity_error(session: AsyncSession, obj: object) -> None:
    with pytest.raises(IntegrityError):
        async with session.begin_nested():
            session.add(obj)
            await session.flush()


async def test_all_tables_created(session: AsyncSession) -> None:
    rows = await session.execute(
        text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
    )
    assert EXPECTED_TABLES <= {r[0] for r in rows}


async def test_user_defaults_and_case_insensitive_email(session: AsyncSession) -> None:
    user = await make_user(session, "Mixed@Example.com")
    await session.refresh(user)
    assert user.role == UserRole.CUSTOMER
    assert user.is_active is True

    found = await session.scalar(select(User).where(User.email == "mixed@example.COM"))
    assert found is not None and found.id == user.id
    await expect_integrity_error(
        session, User(email="MIXED@example.com", full_name="Dup", password_hash="x")
    )


async def test_restaurant_defaults(session: AsyncSession) -> None:
    restaurant = await make_restaurant(session)
    await session.refresh(restaurant)
    assert restaurant.is_active is True
    assert restaurant.accepting_orders is False
    assert restaurant.can_order is False


async def test_dish_price_check(session: AsyncSession) -> None:
    restaurant = await make_restaurant(session)
    await expect_integrity_error(
        session, Dish(restaurant_id=restaurant.id, name="Free", price_minor=0)
    )


async def test_dish_name_unique_in_active_menu_only(session: AsyncSession) -> None:
    restaurant = await make_restaurant(session)
    dish = Dish(restaurant_id=restaurant.id, name="Бургер", price_minor=15000)
    session.add(dish)
    await session.flush()

    await expect_integrity_error(
        session, Dish(restaurant_id=restaurant.id, name="бургер", price_minor=100)
    )

    dish.deleted_at = datetime.now(UTC)
    await session.flush()
    session.add(Dish(restaurant_id=restaurant.id, name="Бургер", price_minor=16000))
    await session.flush()


async def test_manager_belongs_to_one_restaurant(session: AsyncSession) -> None:
    admin = await make_user(session, "admin@example.com")
    manager = await make_user(session, "m@example.com")
    r1 = await make_restaurant(session)
    r2 = await make_restaurant(session)
    session.add(RestaurantManager(user_id=manager.id, restaurant_id=r1.id, assigned_by=admin.id))
    await session.flush()
    await expect_integrity_error(
        session, RestaurantManager(user_id=manager.id, restaurant_id=r2.id, assigned_by=admin.id)
    )


async def test_cart_quantity_range(session: AsyncSession) -> None:
    user = await make_user(session)
    restaurant = await make_restaurant(session)
    dish = Dish(restaurant_id=restaurant.id, name="D", price_minor=100)
    session.add_all([dish, Cart(user_id=user.id, restaurant_id=restaurant.id)])
    await session.flush()
    await expect_integrity_error(session, CartItem(user_id=user.id, dish_id=dish.id, quantity=51))


async def test_order_line_total_check_and_idempotency_key(session: AsyncSession) -> None:
    user = await make_user(session)
    restaurant = await make_restaurant(session)
    key = uuid4()

    def new_order(number: str) -> Order:
        return Order(
            order_number=number,
            customer_id=user.id,
            restaurant_id=restaurant.id,
            total_minor=42000,
            delivery_address="Praha 1",
            contact_phone="+420777123456",
            restaurant_name=restaurant.name,
            idempotency_key=key,
        )

    order = new_order("FR-TEST-1")
    session.add(order)
    await session.flush()
    await session.refresh(order)
    assert order.status == "PLACED"
    assert order.version == 1
    assert order.currency == "CZK"
    assert order.payment_status == "SIMULATED_PAID"

    await expect_integrity_error(
        session,
        OrderItem(
            order_id=order.id,
            dish_name="Бургер",
            unit_price_minor=15000,
            quantity=2,
            line_total_minor=29999,
        ),
    )
    await expect_integrity_error(session, new_order("FR-TEST-2"))


async def test_order_number_sequence(session: AsyncSession) -> None:
    first = await session.scalar(select(order_number_seq.next_value()))
    second = await session.scalar(select(order_number_seq.next_value()))
    assert first is not None and second == first + 1


async def test_seed_is_idempotent(session: AsyncSession) -> None:
    settings = Settings(seed_admin_password="admin123", seed_demo_password="demo12345")

    async def counts() -> tuple[int | None, ...]:
        return tuple(
            [
                await session.scalar(select(func.count()).select_from(model))
                for model in (User, Restaurant, Dish, RestaurantManager, Order, OrderStatusEvent)
            ]
        )

    await run_seed(session, settings)
    after_first = await counts()
    await run_seed(session, settings)
    assert await counts() == after_first
    # admin + 7 managers + 3 customers; 7 restaurants; 24 dishes; 7 sample orders
    assert after_first[:5] == (11, 7, 24, 7, 7)

    # The PRD scenario prices stay exactly as in section 17.3
    burger = await session.scalar(select(Dish).where(Dish.name == "Бургер"))
    salad = await session.scalar(select(Dish).where(Dish.name == "Салат"))
    pizza = await session.scalar(select(Dish).where(Dish.name == "Пицца"))
    assert burger is not None and burger.price_minor == 15000
    assert salad is not None and salad.price_minor == 12000
    assert pizza is not None and pizza.price_minor == 20000

    sushi = await session.scalar(select(Restaurant).where(Restaurant.name == "Sushi Go"))
    assert sushi is not None and sushi.can_order is False
    diner = await session.scalar(select(Restaurant).where(Restaurant.name == "Old Diner"))
    assert diner is not None and diner.is_active is False
    shake = await session.scalar(select(Dish).where(Dish.name == "Милкшейк"))
    assert shake is not None and shake.is_available is False

    # Every demo restaurant and dish has a bundled photo
    missing = await session.scalar(
        select(func.count()).select_from(Dish).where(Dish.image_url.is_(None))
    )
    assert missing == 0
    assert burger.image_url == "/images/burger.jpg"
    assert sushi.image_url == "/images/cover-sushi-go.jpg"


async def test_seed_adds_photos_to_an_older_database(session: AsyncSession) -> None:
    """Databases seeded before photos existed get them on the next start."""
    settings = Settings(seed_demo_password="demo12345")
    await run_seed(session, settings)
    burger = await session.scalar(select(Dish).where(Dish.name == "Бургер"))
    roma = await session.scalar(select(Restaurant).where(Restaurant.name == "Pizza Roma"))
    assert burger is not None and roma is not None
    burger.image_url = None
    roma.image_url = None
    await session.flush()

    await run_seed(session, settings)
    assert burger.image_url == "/images/burger.jpg"
    assert roma.image_url == "/images/cover-pizza-roma.jpg"


async def test_seed_orders_follow_the_rules(session: AsyncSession) -> None:
    await run_seed(session, Settings(seed_demo_password="demo12345"))

    orders = (
        await session.scalars(
            select(Order).options(selectinload(Order.items), selectinload(Order.events))
        )
    ).all()
    statuses = sorted(o.status.value for o in orders)
    assert statuses == sorted(
        ["COMPLETED", "COMPLETED", "CANCELLED", "REJECTED", "PREPARING", "ACCEPTED", "PLACED"]
    )
    for o in orders:
        assert o.total_minor == sum(i.line_total_minor for i in o.items)
        # History: starts with PLACED, ends with the current status, every step is allowed
        assert o.events[0].from_status is None and o.events[0].to_status == "PLACED"
        assert o.events[-1].to_status == o.status
        for event in o.events[1:]:
            assert event.from_status is not None
            assert (event.from_status, event.to_status) in TRANSITIONS
        assert o.version == len(o.events)
    # Numbers follow the order in which they were placed
    by_time = sorted(orders, key=lambda o: o.created_at)
    assert [o.order_number for o in by_time] == sorted(o.order_number for o in orders)
