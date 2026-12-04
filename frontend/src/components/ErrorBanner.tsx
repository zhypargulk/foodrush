import { errorText } from '../i18n/errorText'

export function ErrorBanner({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      {errorText(error)}
    </div>
  )
}
