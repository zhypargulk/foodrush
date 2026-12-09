import type { OrderStatus, UserRole } from '../api/types'

export const roleLabels: Record<UserRole, string> = {
  CUSTOMER: 'Клиент',
  MANAGER: 'Менеджер ресторана',
  ADMIN: 'Администратор',
}

// OrderStatusBadge labels (section 14.3)
export const statusLabels: Record<OrderStatus, string> = {
  PLACED: 'Оформлен',
  ACCEPTED: 'Принят',
  PREPARING: 'Готовится',
  READY: 'Готов',
  COMPLETED: 'Выполнен',
  CANCELLED: 'Отменён',
  REJECTED: 'Отклонён',
}

// Messages for ApiError.code (section 11.3); unknown codes fall back to the server message
export const errorMessages: Record<string, string> = {
  UNAUTHENTICATED: 'Войдите, чтобы продолжить',
  INVALID_CREDENTIALS: 'Неверный email или пароль',
  INVALID_REFRESH: 'Сессия истекла, войдите снова',
  USER_BLOCKED: 'Учётная запись заблокирована. Обратитесь к администратору',
  FORBIDDEN: 'Недостаточно прав',
  RESTAURANT_NOT_FOUND: 'Ресторан не найден',
  DISH_NOT_FOUND: 'Блюдо не найдено — возможно, его уже удалили',
  DISH_NAME_TAKEN: 'Блюдо с таким названием уже есть в меню',
  RESTAURANT_INACTIVE: 'Ресторан деактивирован администратором — включить приём заказов нельзя',
  CART_RESTAURANT_CONFLICT: 'В одном заказе могут быть блюда только из одного ресторана',
  DISH_UNAVAILABLE: 'Некоторые блюда больше недоступны — удалите их из корзины',
  QUANTITY_OUT_OF_RANGE: 'Одного блюда можно заказать от 1 до 50 штук',
  CART_ITEM_NOT_FOUND: 'Этого блюда уже нет в корзине',
  CART_EMPTY: 'Корзина пуста',
  RESTAURANT_NOT_ACCEPTING: 'Ресторан сейчас не принимает заказы',
  PRICE_CHANGED: 'Цены изменились. Проверьте новый итог и подтвердите заказ ещё раз',
  ORDER_NOT_FOUND: 'Заказ не найден',
  INVALID_STATUS_TRANSITION: 'Статус заказа уже изменился — обновили страницу',
  ORDER_VERSION_CONFLICT: 'Заказ уже изменили в другой вкладке — доска обновлена',
  USER_NOT_FOUND: 'Пользователь не найден',
  MANAGER_ALREADY_ASSIGNED: 'Этот менеджер уже работает в другом ресторане. Сначала снимите его там',
  USER_IS_ADMIN: 'Администратора нельзя назначить менеджером',
  CANNOT_BLOCK_SELF: 'Нельзя заблокировать собственную учётную запись',
  EMAIL_TAKEN: 'Этот email уже зарегистрирован',
  VALIDATION_ERROR: 'Проверьте введённые данные',
  RATE_LIMITED: 'Слишком много попыток. Попробуйте через минуту',
  INTERNAL_ERROR: 'Что-то пошло не так. Попробуйте ещё раз',
  NETWORK_ERROR: 'Нет связи с сервером',
}
