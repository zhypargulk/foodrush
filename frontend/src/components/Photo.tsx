import { useState } from 'react'
import { foodEmoji } from './foodEmoji'

type PhotoProps = {
  src?: string | null
  alt: string
  className?: string
  /** Text to pick the placeholder emoji from (dish name or cuisine); defaults to alt */
  hint?: string
}

/** A photo that degrades to a warm gradient with a food emoji when missing or broken. */
export function Photo(props: PhotoProps) {
  // Remount on a new src so a previous load error doesn't stick
  return <PhotoInner key={props.src ?? 'none'} {...props} />
}

function PhotoInner({ src, alt, className = '', hint }: PhotoProps) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return (
      <div role="img" aria-label={alt} className={`flex items-center justify-center bg-gradient-to-br from-brand-100 via-amber-100 to-brand-200 ${className}`}>
        <span aria-hidden className="text-5xl drop-shadow-sm select-none">
          {foodEmoji(hint ?? alt)}
        </span>
      </div>
    )
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} className={`object-cover ${className}`} />
}
