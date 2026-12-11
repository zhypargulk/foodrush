import { z } from 'zod'
import { imageUrlSchema } from '../../components/imageUrl'
import { email, fullName, password } from '../auth/schemas'

// Mirrors section 11.2
export const restaurantSchema = z.object({
  name: z.string().trim().min(2, 'Минимум 2 символа').max(120, 'Максимум 120 символов'),
  cuisine: z.string().trim().min(2, 'Минимум 2 символа').max(60, 'Максимум 60 символов'),
  description: z.string().trim().max(500, 'Максимум 500 символов'),
  image_url: imageUrlSchema,
})

export const userSchema = z.object({
  full_name: fullName,
  email,
  password,
  role: z.enum(['CUSTOMER', 'MANAGER']),
})
