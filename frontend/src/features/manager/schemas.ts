import { z } from 'zod'
import { parseMoney } from '../../components/formatMoney'
import { imageUrlSchema } from '../../components/imageUrl'

// Mirrors section 11.2; the server stays the source of truth
const description = z.string().trim().max(500, 'Максимум 500 символов')

export const dishSchema = z.object({
  name: z.string().trim().min(2, 'Минимум 2 символа').max(120, 'Максимум 120 символов'),
  description,
  price: z
    .string()
    .refine((v) => parseMoney(v) !== null, 'Введите цену, например 150 или 149,90')
    .refine((v) => {
      const minor = parseMoney(v)
      return minor === null || (minor >= 1 && minor <= 10_000_000)
    }, 'Цена от 0,01 до 100 000 Kč'),
  image_url: imageUrlSchema,
  is_available: z.boolean(),
})

export const restaurantSchema = z.object({
  cuisine: z.string().trim().min(2, 'Минимум 2 символа').max(60, 'Максимум 60 символов'),
  description,
  image_url: imageUrlSchema,
})
