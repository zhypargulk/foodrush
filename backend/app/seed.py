"""Idempotent seed data (section 17.3). Runs on every container start, never duplicates rows."""

import asyncio
import logging
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.db import SessionLocal, engine
from app.domain.roles import UserRole
from app.models import Dish, Restaurant, RestaurantManager, User
from app.security.passwords import hash_password

logger = logging.getLogger("app.seed")


@dataclass(frozen=True)
class DemoRestaurant:
    name: str
    cuisine: str
    description: str
    accepting_orders: bool
    manager_email: str
    manager_name: str
    dishes: list[tuple[str, str, int]]  # name, description, price_minor


# Prices in minor units match PRD scenarios: burger 150 CZK, salad 120 CZK, pizza 200 CZK
DEMO_RESTAURANTS = [
    DemoRestaurant(
        name="Burger Point",
        cuisine="Американская",
        description="Бургеры и салаты",
        accepting_orders=True,
        manager_email="manager.burger@foodrush.local",
        manager_name="Менеджер Burger Point",
        dishes=[
            ("Бургер", "Говяжья котлета, сыр, овощи", 15000),
            ("Салат", "Свежие овощи с заправкой", 12000),
        ],
    ),
    DemoRestaurant(
        name="Pizza Roma",
        cuisine="Итальянская",
        description="Пицца из дровяной печи",
        accepting_orders=True,
        manager_email="manager.pizza@foodrush.local",
        manager_name="Менеджер Pizza Roma",
        dishes=[("Пицца", "Маргарита, 32 см", 20000)],
    ),
    DemoRestaurant(
        name="Sushi Go",
        cuisine="Японская",
        description="Роллы и супы",
        accepting_orders=False,
        manager_email="manager.sushi@foodrush.local",
        manager_name="Менеджер Sushi Go",
        dishes=[
            ("Ролл Филадельфия", "Лосось, сливочный сыр", 25000),
            ("Мисо-суп", "Тофу, водоросли вакаме", 8000),
        ],
    ),
]

DEMO_CUSTOMER = {
    "email": "customer@foodrush.local",
    "full_name": "Демо Клиент",
    "phone": "+420777123456",
    "default_address": "Praha 1, Václavské náměstí 1",
}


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
            )
            session.add(restaurant)
            await session.flush()
            logger.info("created restaurant %s", restaurant.name)

        for name, description, price in data.dishes:
            exists = await session.scalar(
                select(Dish.id).where(
                    Dish.restaurant_id == restaurant.id,
                    func.lower(Dish.name) == name.lower(),
                    Dish.deleted_at.is_(None),
                )
            )
            if exists is None:
                session.add(
                    Dish(
                        restaurant_id=restaurant.id,
                        name=name,
                        description=description,
                        price_minor=price,
                    )
                )

        manager = await get_or_create_user(
            session, data.manager_email, data.manager_name, password, UserRole.MANAGER
        )
        if await session.get(RestaurantManager, manager.id) is None:
            session.add(
                RestaurantManager(
                    user_id=manager.id, restaurant_id=restaurant.id, assigned_by=admin.id
                )
            )

    await get_or_create_user(
        session,
        DEMO_CUSTOMER["email"],
        DEMO_CUSTOMER["full_name"],
        password,
        UserRole.CUSTOMER,
        phone=DEMO_CUSTOMER["phone"],
        default_address=DEMO_CUSTOMER["default_address"],
    )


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
