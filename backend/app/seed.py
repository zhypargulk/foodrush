"""Idempotent seed data (section 17.3). Runs on every container start, never duplicates rows."""

import asyncio
import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import NamedTuple
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.db import SessionLocal, engine
from app.domain.order_state import OrderStatus
from app.domain.roles import UserRole
from app.models import Dish, Order, OrderItem, OrderStatusEvent, Restaurant, RestaurantManager, User
from app.repositories.orders import next_order_number
from app.security.passwords import hash_password

logger = logging.getLogger("app.seed")


class DemoDish(NamedTuple):
    name: str
    description: str
    price_minor: int
    image: str | None = None  # file in frontend/public/images (see CREDITS.md there)
    is_available: bool = True


@dataclass(frozen=True)
class DemoRestaurant:
    name: str
    cuisine: str
    description: str
    accepting_orders: bool
    manager_email: str
    manager_name: str
    dishes: list[DemoDish]
    cover: str | None = None
    is_active: bool = True


# The first three are the PRD scenario restaurants (section 17.3): burger 150 CZK, salad 120 CZK,
# pizza 200 CZK, Sushi Go not accepting orders. The rest only make the catalog look lived-in.
DEMO_RESTAURANTS = [
    DemoRestaurant(
        name="Burger Point",
        cover="cover-burger-point",
        cuisine="Американская",
        description="Бургеры и салаты",
        accepting_orders=True,
        manager_email="manager.burger@foodrush.local",
        manager_name="Менеджер Burger Point",
        dishes=[
            DemoDish("Бургер", "Говяжья котлета, сыр, овощи", 15000, "burger"),
            DemoDish("Салат", "Свежие овощи с заправкой", 12000, "salad"),
            DemoDish("Чизбургер", "Двойной сыр чеддер, маринованные огурцы", 17900, "cheeseburger"),
            DemoDish("Картофель фри", "Хрустящий, с морской солью", 6900, "fries"),
            DemoDish("Лимонад", "Домашний, с мятой, 0,4 л", 5900, "lemonade"),
            DemoDish(
                "Милкшейк", "Ванильный, 0,4 л — временно нет", 8900, "milkshake", is_available=False
            ),
        ],
    ),
    DemoRestaurant(
        name="Pizza Roma",
        cover="cover-pizza-roma",
        cuisine="Итальянская",
        description="Пицца из дровяной печи",
        accepting_orders=True,
        manager_email="manager.pizza@foodrush.local",
        manager_name="Менеджер Pizza Roma",
        dishes=[
            DemoDish("Пицца", "Маргарита, 32 см", 20000, "pizza-margherita"),
            DemoDish("Пицца Пепперони", "Пепперони и моцарелла, 32 см", 23900, "pizza-pepperoni"),
            DemoDish("Паста карбонара", "Гуанчиале, яйцо, пекорино", 21000, "carbonara"),
            DemoDish("Тирамису", "Классический, с маскарпоне", 11000, "tiramisu"),
        ],
    ),
    DemoRestaurant(
        name="Sushi Go",
        cover="cover-sushi-go",
        cuisine="Японская",
        description="Роллы и супы",
        accepting_orders=False,
        manager_email="manager.sushi@foodrush.local",
        manager_name="Менеджер Sushi Go",
        dishes=[
            DemoDish("Ролл Филадельфия", "Лосось, сливочный сыр", 25000, "philadelphia-roll"),
            DemoDish("Мисо-суп", "Тофу, водоросли вакаме", 8000, "miso-soup"),
        ],
    ),
    DemoRestaurant(
        name="Pho Viet",
        cover="cover-pho-viet",
        cuisine="Вьетнамская",
        description="Суп фо и спринг-роллы по семейным рецептам",
        accepting_orders=True,
        manager_email="manager.pho@foodrush.local",
        manager_name="Менеджер Pho Viet",
        dishes=[
            DemoDish("Фо бо", "Говяжий бульон, рисовая лапша, зелень", 18900, "pho-bo"),
            DemoDish("Фо га", "Куриный бульон, рисовая лапша", 17500, "pho-ga"),
            DemoDish("Спринг-роллы", "Свежие, с креветками, 4 шт.", 12900, "spring-rolls"),
            DemoDish("Вьетнамский кофе", "Со сгущённым молоком", 6500, "vietnamese-coffee"),
        ],
    ),
    DemoRestaurant(
        name="Curry House",
        cover="cover-curry-house",
        cuisine="Индийская",
        description="Карри, тандыр и лепёшки наан",
        accepting_orders=True,
        manager_email="manager.curry@foodrush.local",
        manager_name="Менеджер Curry House",
        dishes=[
            DemoDish(
                "Курица тикка масала", "В томатно-сливочном соусе, с рисом", 22900, "tikka-masala"
            ),
            DemoDish("Палак панир", "Шпинат и домашний сыр, с рисом", 19900, "palak-paneer"),
            DemoDish("Наан с чесноком", "Из тандыра", 4900, "naan"),
            DemoDish("Манго ласси", "0,3 л", 6900, "mango-lassi"),
        ],
    ),
    DemoRestaurant(
        name="Green Bowl",
        cover="cover-green-bowl",
        cuisine="Вегетарианская",
        description="Боулы, супы и смузи без мяса",
        accepting_orders=True,
        manager_email="manager.green@foodrush.local",
        manager_name="Менеджер Green Bowl",
        dishes=[
            DemoDish("Будда-боул", "Киноа, нут, авокадо, тахини", 19900, "buddha-bowl"),
            DemoDish("Тыквенный суп", "С кокосовым молоком", 12900, "pumpkin-soup"),
            DemoDish("Смузи «Ягодный»", "Клубника, банан, овсяное молоко", 8900, "smoothie"),
        ],
    ),
    DemoRestaurant(
        name="Old Diner",
        cover="cover-old-diner",
        cuisine="Американская",
        description="Закрылся — пример деактивированного ресторана",
        accepting_orders=False,
        manager_email="manager.diner@foodrush.local",
        manager_name="Менеджер Old Diner",
        dishes=[DemoDish("Хот-дог", "Классический", 9900, "hot-dog")],
        is_active=False,
    ),
]

DEMO_CUSTOMER = {
    "email": "customer@foodrush.local",
    "full_name": "Демо Клиент",
    "phone": "+420777123456",
    "default_address": "Praha 1, Václavské náměstí 1",
}

# More customers, so the manager board has orders from different people
EXTRA_CUSTOMERS = [
    {
        "email": "anna@foodrush.local",
        "full_name": "Анна Новак",
        "phone": "+420777200300",
        "default_address": "Praha 2, Vinohradská 12",
    },
    {
        "email": "petr@foodrush.local",
        "full_name": "Пётр Свобода",
        "phone": "+420777400500",
        "default_address": "Praha 7, Dukelských hrdinů 45",
    },
]


@dataclass(frozen=True)
class DemoOrder:
    """A sample order: who, where, what, how far it got and how long ago it was placed."""

    customer: str
    restaurant: str
    lines: list[tuple[str, int]]  # dish name, quantity
    path: list[OrderStatus]  # statuses after PLACED, in order
    hours_ago: float
    reason: str | None = None


DEMO_ORDERS = [
    # History of the demo customer: every tab of "Мои заказы" has something
    DemoOrder(
        "customer@foodrush.local",
        "Pizza Roma",
        [("Пицца", 1), ("Тирамису", 2)],
        [OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.COMPLETED],
        hours_ago=50,
    ),
    DemoOrder(
        "customer@foodrush.local",
        "Burger Point",
        [("Чизбургер", 1), ("Картофель фри", 1)],
        [OrderStatus.CANCELLED],
        hours_ago=26,
        reason="Передумал, закажу позже",
    ),
    DemoOrder(
        "customer@foodrush.local",
        "Curry House",
        [("Курица тикка масала", 1), ("Наан с чесноком", 2)],
        [OrderStatus.REJECTED],
        hours_ago=20,
        reason="Кухня закрывается раньше обычного",
    ),
    DemoOrder(
        "customer@foodrush.local",
        "Pho Viet",
        [("Фо бо", 2), ("Спринг-роллы", 1)],
        [OrderStatus.ACCEPTED, OrderStatus.PREPARING],
        hours_ago=0.3,
    ),
    # Orders from other customers on the Burger Point board (manager.burger@foodrush.local)
    DemoOrder(
        "anna@foodrush.local",
        "Burger Point",
        [("Бургер", 2), ("Лимонад", 2)],
        [OrderStatus.ACCEPTED],
        hours_ago=0.25,
    ),
    DemoOrder("petr@foodrush.local", "Burger Point", [("Чизбургер", 1)], [], hours_ago=0.1),
    DemoOrder(
        "anna@foodrush.local",
        "Burger Point",
        [("Салат", 1)],
        [OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.COMPLETED],
        hours_ago=30,
    ),
]


def image_path(name: str | None) -> str | None:
    return f"/images/{name}.jpg" if name else None


async def get_or_create_user(
    session: AsyncSession, email: str, full_name: str, password: str, role: UserRole, **extra: str
) -> User:
    user = await session.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            email=email,
            full_name=full_name,
            password_hash=hash_password(password),
            role=role,
            **extra,
        )
        session.add(user)
        await session.flush()
        logger.info("created user %s (%s)", email, role)
    return user


async def seed_demo(session: AsyncSession, admin: User, password: str) -> None:
    for data in DEMO_RESTAURANTS:
        restaurant = await session.scalar(select(Restaurant).where(Restaurant.name == data.name))
        if restaurant is None:
            restaurant = Restaurant(
                name=data.name,
                cuisine=data.cuisine,
                description=data.description,
                accepting_orders=data.accepting_orders,
                is_active=data.is_active,
                image_url=image_path(data.cover),
            )
            session.add(restaurant)
            await session.flush()
            logger.info("created restaurant %s", restaurant.name)
        elif restaurant.image_url is None and data.cover:
            restaurant.image_url = image_path(data.cover)  # databases seeded before photos existed

        for dish in data.dishes:
            existing = await session.scalar(
                select(Dish).where(
                    Dish.restaurant_id == restaurant.id,
                    func.lower(Dish.name) == dish.name.lower(),
                    Dish.deleted_at.is_(None),
                )
            )
            if existing is None:
                session.add(
                    Dish(
                        restaurant_id=restaurant.id,
                        name=dish.name,
                        description=dish.description,
                        price_minor=dish.price_minor,
                        image_url=image_path(dish.image),
                        is_available=dish.is_available,
                    )
                )
            elif existing.image_url is None and dish.image:
                existing.image_url = image_path(dish.image)

        manager = await get_or_create_user(
            session, data.manager_email, data.manager_name, password, UserRole.MANAGER
        )
        if await session.get(RestaurantManager, manager.id) is None:
            session.add(
                RestaurantManager(
                    user_id=manager.id, restaurant_id=restaurant.id, assigned_by=admin.id
                )
            )

    for customer in [DEMO_CUSTOMER, *EXTRA_CUSTOMERS]:
        await get_or_create_user(
            session,
            customer["email"],
            customer["full_name"],
            password,
            UserRole.CUSTOMER,
            phone=customer["phone"],
            default_address=customer["default_address"],
        )
    await session.flush()
    await seed_orders(session)


async def seed_orders(session: AsyncSession) -> None:
    """Sample orders, created once: only while the orders table is still empty.

    They follow the same rules as real ones: the items are a snapshot of current prices and
    every status change is in the history, made by the customer or the restaurant's manager.
    """
    if await session.scalar(select(func.count()).select_from(Order)):
        return
    now = datetime.now(UTC)
    for data in sorted(DEMO_ORDERS, key=lambda o: -o.hours_ago):  # numbers follow time
        customer = await session.scalar(select(User).where(User.email == data.customer))
        restaurant = await session.scalar(
            select(Restaurant).where(Restaurant.name == data.restaurant)
        )
        assert customer is not None and restaurant is not None
        manager_id = await session.scalar(
            select(RestaurantManager.user_id).where(
                RestaurantManager.restaurant_id == restaurant.id
            )
        )
        assert manager_id is not None

        items = []
        for name, quantity in data.lines:
            dish = await session.scalar(
                select(Dish).where(Dish.restaurant_id == restaurant.id, Dish.name == name)
            )
            assert dish is not None, name
            items.append(
                OrderItem(
                    dish_id=dish.id,
                    dish_name=dish.name,
                    unit_price_minor=dish.price_minor,
                    quantity=quantity,
                    line_total_minor=dish.price_minor * quantity,
                )
            )

        placed_at = now - timedelta(hours=data.hours_ago)
        events = [
            OrderStatusEvent(
                from_status=None,
                to_status=OrderStatus.PLACED,
                actor_id=customer.id,
                created_at=placed_at,
            )
        ]
        status = OrderStatus.PLACED
        for step, target in enumerate(data.path, start=1):
            events.append(
                OrderStatusEvent(
                    from_status=status,
                    to_status=target,
                    actor_id=customer.id if target == OrderStatus.CANCELLED else manager_id,
                    reason=data.reason
                    if target in (OrderStatus.CANCELLED, OrderStatus.REJECTED)
                    else None,
                    created_at=placed_at + timedelta(minutes=4 * step),
                )
            )
            status = target

        session.add(
            Order(
                order_number=await next_order_number(session),
                customer_id=customer.id,
                restaurant_id=restaurant.id,
                status=status,
                total_minor=sum(i.line_total_minor for i in items),
                delivery_address=customer.default_address or "Praha 1",
                contact_phone=customer.phone or "+420777000000",
                restaurant_name=restaurant.name,
                status_reason=data.reason,
                idempotency_key=uuid4(),
                version=1 + len(data.path),
                created_at=placed_at,
                updated_at=events[-1].created_at,
                items=items,
                events=events,
            )
        )
    await session.flush()
    logger.info("created %d sample orders", len(DEMO_ORDERS))


async def run_seed(session: AsyncSession, settings: Settings) -> None:
    admin = await get_or_create_user(
        session,
        settings.seed_admin_email,
        "Администратор",
        settings.seed_admin_password,
        UserRole.ADMIN,
    )
    if settings.seed_demo_data:
        await seed_demo(session, admin, settings.seed_demo_password)


async def main() -> None:
    async with SessionLocal() as session, session.begin():
        await run_seed(session, get_settings())
    await engine.dispose()
    logger.info("seed complete")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
    asyncio.run(main())
