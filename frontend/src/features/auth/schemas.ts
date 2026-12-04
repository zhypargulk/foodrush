import { z } from 'zod'

// Mirrors the server rules in section 11.2; the server stays the source of truth
export const fullName = z.string().trim().min(2, 'Минимум 2 символа').max(100, 'Максимум 100 символов')
export const password = z
  .string()
  .min(8, 'Минимум 8 символов')
  .max(128, 'Максимум 128 символов')
  .regex(/\p{L}/u, 'Нужна хотя бы одна буква')
  .regex(/\d/, 'Нужна хотя бы одна цифра')
export const email = z.string().trim().min(1, 'Введите email').max(254).email('Некорректный email')
export const phone = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, 'Формат: +420777123456')
export const address = z.string().trim().min(5, 'Минимум 5 символов').max(300, 'Максимум 300 символов')

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Введите email'),
  password: z.string().min(1, 'Введите пароль'),
})

export const registerSchema = z.object({ full_name: fullName, email, password })

export const profileSchema = z.object({
  full_name: fullName,
  phone: z.union([z.literal(''), phone]),
  default_address: z.union([z.literal(''), address]),
})
