import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { ApiError } from '../../api/client'

/** Puts 422 details.fields onto form fields. Returns true when something was attached. */
export function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: Path<T>[]): boolean {
  if (!(error instanceof ApiError)) return false
  let applied = false
  for (const [field, message] of Object.entries(error.fieldErrors)) {
    if ((fields as string[]).includes(field)) {
      setError(field as Path<T>, { message })
      applied = true
    }
  }
  return applied
}
