from typing import Any


class AppError(Exception):
    """Business error rendered as {"error": {code, message, details, request_id}} (section 9.1)."""

    status_code = 400
    code = "BAD_REQUEST"
    message = "Некорректный запрос"

    def __init__(
        self,
        code: str | None = None,
        message: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        self.code = code or self.code
        self.message = message or self.message
        self.details = details or {}
        self.headers: dict[str, str] = {}  # extra response headers, e.g. Set-Cookie
        super().__init__(self.message)


class InvalidInput(AppError):
    """Bad input found outside Pydantic; same shape as 422 VALIDATION_ERROR (11.2)."""

    status_code = 422
    code = "VALIDATION_ERROR"
    message = "Проверьте введённые данные"


class NotFound(AppError):
    status_code = 404
    code = "NOT_FOUND"
    message = "Не найдено"


class Forbidden(AppError):
    status_code = 403
    code = "FORBIDDEN"
    message = "Недостаточно прав"


class Unauthenticated(AppError):
    status_code = 401
    code = "UNAUTHENTICATED"
    message = "Требуется вход"


class Conflict(AppError):
    status_code = 409
    code = "CONFLICT"
    message = "Конфликт состояния"


# Auth errors (section 11.3)


class RateLimited(AppError):
    status_code = 429
    code = "RATE_LIMITED"
    message = "Слишком много попыток входа. Попробуйте через минуту"


class InvalidCredentials(Unauthenticated):
    code = "INVALID_CREDENTIALS"
    message = "Неверный email или пароль"


class InvalidRefresh(Unauthenticated):
    code = "INVALID_REFRESH"
    message = "Сессия истекла, войдите снова"


class UserBlocked(Forbidden):
    code = "USER_BLOCKED"
    message = "Учётная запись заблокирована"


class EmailTaken(Conflict):
    code = "EMAIL_TAKEN"
    message = "Этот email уже зарегистрирован"


# Catalog errors


class RestaurantNotFound(NotFound):
    code = "RESTAURANT_NOT_FOUND"
    message = "Ресторан не найден"


class DishNotFound(NotFound):
    code = "DISH_NOT_FOUND"
    message = "Блюдо не найдено"


# Manager errors


class DishNameTaken(Conflict):
    code = "DISH_NAME_TAKEN"
    message = "Блюдо с таким названием уже есть в меню"


class RestaurantInactive(Conflict):
    code = "RESTAURANT_INACTIVE"
    message = "Ресторан деактивирован администратором"


# Cart errors


class CartRestaurantConflict(Conflict):
    code = "CART_RESTAURANT_CONFLICT"
    message = "В одном заказе могут быть блюда только из одного ресторана"


class DishUnavailable(Conflict):
    code = "DISH_UNAVAILABLE"
    message = "Некоторые блюда больше недоступны"


class QuantityOutOfRange(AppError):
    status_code = 422
    code = "QUANTITY_OUT_OF_RANGE"
    message = "Количество одного блюда — от 1 до 50"


class CartItemNotFound(NotFound):
    code = "CART_ITEM_NOT_FOUND"
    message = "Этого блюда нет в корзине"


# Order errors


class CartEmpty(Conflict):
    code = "CART_EMPTY"
    message = "Корзина пуста"


class RestaurantNotAccepting(Conflict):
    code = "RESTAURANT_NOT_ACCEPTING"
    message = "Ресторан сейчас не принимает заказы"


class PriceChanged(Conflict):
    code = "PRICE_CHANGED"
    message = "Итог заказа изменился, проверьте корзину"


class OrderNotFound(NotFound):
    code = "ORDER_NOT_FOUND"
    message = "Заказ не найден"


class InvalidStatusTransition(Conflict):
    code = "INVALID_STATUS_TRANSITION"
    message = "Такой переход статуса заказа невозможен"


class ForbiddenTransition(Forbidden):
    code = "FORBIDDEN"
    message = "Этот переход статуса выполняет другая сторона"


class OrderVersionConflict(Conflict):
    code = "ORDER_VERSION_CONFLICT"
    message = "Заказ уже изменил кто-то другой, обновите страницу"


# Admin errors


class UserNotFound(NotFound):
    code = "USER_NOT_FOUND"
    message = "Пользователь не найден"


class ManagerAlreadyAssigned(Conflict):
    code = "MANAGER_ALREADY_ASSIGNED"
    message = "Менеджер уже работает в другом ресторане"


class UserIsAdmin(Conflict):
    code = "USER_IS_ADMIN"
    message = "Администратора нельзя назначить менеджером"


class CannotBlockSelf(Conflict):
    code = "CANNOT_BLOCK_SELF"
    message = "Нельзя заблокировать собственную учётную запись"
