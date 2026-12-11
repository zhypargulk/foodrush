import type { InputHTMLAttributes, Ref } from 'react'
import { Field } from './Field'
import { Photo } from './Photo'
import { isImageUrl } from './imageUrl'

type ImageUrlFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Current text of the field, for the live preview */
  value?: string
  /** Name of the dish or restaurant: picks the placeholder emoji */
  subject: string
  error?: string
  ref?: Ref<HTMLInputElement>
}

/** Photo link with a live preview; the placeholder shows what customers see without a photo. */
export function ImageUrlField({ value = '', subject, error, ...input }: ImageUrlFieldProps) {
  return (
    <div className="flex items-start gap-4">
      <Photo src={isImageUrl(value) ? value : null} alt="Предпросмотр фото" hint={subject} className="mt-6 size-20 shrink-0 rounded-xl border border-stone-200" />
      <div className="min-w-0 flex-1">
        <Field label="Фото (ссылка)" placeholder="https://… или /images/burger.jpg" hint="Необязательно. Без фото покажем красивую заглушку" error={error} {...input} />
      </div>
    </div>
  )
}
