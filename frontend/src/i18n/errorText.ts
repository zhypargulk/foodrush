import { ApiError } from '../api/client'
import { errorMessages } from './ru'

/** Human-readable text for any error thrown by api() (section 14.3, ErrorBanner). */
export function errorText(error: unknown): string {
  if (error instanceof ApiError) return errorMessages[error.code] ?? error.message
  if (error instanceof TypeError) return errorMessages.NETWORK_ERROR
  return errorMessages.INTERNAL_ERROR
}
