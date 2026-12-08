import type { UserRole } from '../api/types'

export const roleLabels: Record<UserRole, string> = {
  CUSTOMER: 'Клиент',
  MANAGER: 'Менеджер ресторана',
  ADMIN: 'Администратор',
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
  EMAIL_TAKEN: 'Этот email уже зарегистрирован',
  VALIDATION_ERROR: 'Проверьте введённые данные',
  RATE_LIMITED: 'Слишком много попыток. Попробуйте через минуту',
  INTERNAL_ERROR: 'Что-то пошло не так. Попробуйте ещё раз',
  NETWORK_ERROR: 'Нет связи с сервером',
}
