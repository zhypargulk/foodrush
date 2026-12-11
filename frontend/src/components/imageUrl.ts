import { z } from 'zod'

// Same rule as the server (ImageUrl in schemas/common.py): bundled /images/… or any https:// link
const IMAGE_URL = /^(https:\/\/|\/images\/)[^\s"'<>()]+$/

export const isImageUrl = (value: string) => IMAGE_URL.test(value.trim())

export const imageUrlSchema = z
  .string()
  .trim()
  .max(500, 'Максимум 500 символов')
  .refine((v) => v === '' || IMAGE_URL.test(v), 'Ссылка должна начинаться с https:// или /images/')

/** Empty field → null, so saving a form without a photo removes it. */
export const toImageUrl = (value: string) => value.trim() || null
