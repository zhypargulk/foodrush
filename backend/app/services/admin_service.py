from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import (
    CannotBlockSelf,
    EmailTaken,
    ManagerAlreadyAssigned,
    RestaurantNotFound,
    UserIsAdmin,
    UserNotFound,
)
from app.domain.order_state import OrderStatus
from app.domain.roles import UserRole
from app.models import RefreshToken, Restaurant, RestaurantManager, User
from app.repositories import admin as admin_repo
from app.repositories import orders as orders_repo
from app.repositories import users as users_repo
from app.schemas.admin import (
    AdminRestaurantCreate,
    AdminRestaurantOut,
    AdminRestaurantUpdate,
    AdminUserCreate,
    AdminUserOut,
)
from app.schemas.common import Page
from app.schemas.order import StaffOrderOut
from app.security.passwords import hash_password


class AdminService:
    """FR-8: restaurants, managers and access. Each write is one transaction."""

    def __init__(self, session: AsyncSession, admin: User) -> None:
        self.session = session
        self.admin_id = admin.id

    # --- Restaurants ---

    async def list_restaurants(
        self, q: str | None, is_active: bool | None, page: int, page_size: int
    ) -> Page[AdminRestaurantOut]:
        rows, total = await admin_repo.list_restaurants(
            self.session, q=q, is_active=is_active, offset=(page - 1) * page_size, limit=page_size
        )
        managers = await admin_repo.managers_by_restaurant(self.session, [r.id for r in rows])
        return Page(
            items=[AdminRestaurantOut.build(r, managers.get(r.id, [])) for r in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def create_restaurant(self, data: AdminRestaurantCreate) -> AdminRestaurantOut:
        # The manager switches orders on once the menu is ready
        restaurant = Restaurant(**data.model_dump(), is_active=True, accepting_orders=False)
        self.session.add(restaurant)
        await self.session.commit()
        await self.session.refresh(restaurant)
        return AdminRestaurantOut.build(restaurant, [])

    async def update_restaurant(
        self, restaurant_id: UUID, data: AdminRestaurantUpdate
    ) -> AdminRestaurantOut:
        restaurant = await self._lock_restaurant(restaurant_id)
        for field in data.model_fields_set:
            setattr(restaurant, field, getattr(data, field))
        if data.is_active is False:
            # Section 10.5: gone from the catalog; orders in progress are finished (A7)
            restaurant.accepting_orders = False
        await self.session.commit()
        return await self._restaurant_out(restaurant_id)

    async def assign_manager(self, restaurant_id: UUID, user_id: UUID) -> None:
        await self._lock_restaurant(restaurant_id)
        user = await admin_repo.get_user_for_update(self.session, user_id)
        if user is None:
            raise UserNotFound()
        if user.role == UserRole.ADMIN:
            raise UserIsAdmin()
        if user.manager_link is not None:
            if user.manager_link.restaurant_id == restaurant_id:
                return  # PUT is idempotent
            raise ManagerAlreadyAssigned(
                details={"restaurant": {"id": str(user.manager_link.restaurant_id)}}
            )
        user.role = UserRole.MANAGER
        self.session.add(
            RestaurantManager(
                user_id=user.id, restaurant_id=restaurant_id, assigned_by=self.admin_id
            )
        )
        try:
            await self.session.commit()
        except IntegrityError as exc:  # assigned elsewhere at the same moment
            await self.session.rollback()
            raise ManagerAlreadyAssigned() from exc

    async def unassign_manager(self, restaurant_id: UUID, user_id: UUID) -> None:
        user = await admin_repo.get_user_for_update(self.session, user_id)
        link = user.manager_link if user else None
        if user is None or link is None or link.restaurant_id != restaurant_id:
            raise UserNotFound(message="Этот пользователь не менеджер этого ресторана")
        await self.session.delete(await self.session.get(RestaurantManager, user.id))
        user.role = UserRole.CUSTOMER  # access to the restaurant ends at once (8.1)
        await self.session.commit()

    # --- Users ---

    async def list_users(
        self, q: str | None, role: UserRole | None, page: int, page_size: int
    ) -> Page[AdminUserOut]:
        rows, total = await admin_repo.list_users(
            self.session, q=q, role=role, offset=(page - 1) * page_size, limit=page_size
        )
        return Page(
            items=[AdminUserOut.from_user(u) for u in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def create_user(self, data: AdminUserCreate) -> AdminUserOut:
        if await users_repo.email_exists(self.session, data.email):
            raise EmailTaken()
        user = User(
            email=data.email,
            full_name=data.full_name,
            password_hash=hash_password(data.password),
            role=data.role,
        )
        self.session.add(user)
        try:
            await self.session.commit()
        except IntegrityError as exc:
            await self.session.rollback()
            raise EmailTaken() from exc
        return await self._user_out(user.id)

    async def set_user_active(self, user_id: UUID, is_active: bool) -> AdminUserOut:
        if user_id == self.admin_id and not is_active:
            raise CannotBlockSelf()
        user = await admin_repo.get_user_for_update(self.session, user_id)
        if user is None:
            raise UserNotFound()
        user.is_active = is_active
        if not is_active:
            # Blocking ends every session: refresh fails, and access tokens are checked per request
            await self.session.execute(
                update(RefreshToken)
                .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
                .values(revoked_at=datetime.now(UTC))
            )
        await self.session.commit()
        return await self._user_out(user_id)

    # --- Orders (read-only, for support) ---

    async def list_orders(
        self,
        restaurant_id: UUID | None,
        statuses: list[OrderStatus] | None,
        page: int,
        page_size: int,
    ) -> Page[StaffOrderOut]:
        rows, total = await orders_repo.list_orders(
            self.session,
            restaurant_id=restaurant_id,
            statuses=statuses,
            full=True,
            offset=(page - 1) * page_size,
            limit=page_size,
        )
        return Page(
            items=[StaffOrderOut.for_staff(o, None) for o in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    # --- Helpers ---

    async def _lock_restaurant(self, restaurant_id: UUID) -> Restaurant:
        restaurant = await admin_repo.get_restaurant_for_update(self.session, restaurant_id)
        if restaurant is None:
            raise RestaurantNotFound()
        return restaurant

    async def _restaurant_out(self, restaurant_id: UUID) -> AdminRestaurantOut:
        restaurant = await self.session.get(Restaurant, restaurant_id, populate_existing=True)
        assert restaurant is not None
        managers = await admin_repo.managers_by_restaurant(self.session, [restaurant_id])
        return AdminRestaurantOut.build(restaurant, managers.get(restaurant_id, []))

    async def _user_out(self, user_id: UUID) -> AdminUserOut:
        user = await users_repo.get_by_id(self.session, user_id)
        assert user is not None
        return AdminUserOut.from_user(user)
