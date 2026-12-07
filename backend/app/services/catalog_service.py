from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import RestaurantNotFound
from app.repositories import restaurants as restaurants_repo
from app.schemas.catalog import DishOut, RestaurantCard, RestaurantDetail
from app.schemas.common import Page


class CatalogService:
    """Read-only use cases of FR-2, open to everyone including guests."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def search(
        self,
        *,
        q: str | None,
        cuisine: str | None,
        accepting: bool | None,
        page: int,
        page_size: int,
    ) -> Page[RestaurantCard]:
        rows, total = await restaurants_repo.search_active(
            self.session,
            q=q,
            cuisine=cuisine,
            accepting=accepting,
            offset=(page - 1) * page_size,
            limit=page_size,
        )
        return Page(
            items=[RestaurantCard.model_validate(r) for r in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def get_restaurant(self, restaurant_id: UUID) -> RestaurantDetail:
        restaurant = await restaurants_repo.get_active(self.session, restaurant_id)
        if restaurant is None:
            raise RestaurantNotFound()
        menu = await restaurants_repo.list_menu(self.session, restaurant_id)
        return RestaurantDetail(
            **RestaurantCard.model_validate(restaurant).model_dump(),
            menu=[DishOut.model_validate(d) for d in menu],
        )

    async def cuisines(self) -> list[str]:
        return list(await restaurants_repo.list_active_cuisines(self.session))
