import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Страница не найдена</h1>
      <p className="mt-2 text-stone-600">Возможно, ссылка устарела.</p>
      <Link to="/" className="mt-6 inline-block font-medium text-brand-700 hover:underline">
        К ресторанам
      </Link>
    </div>
  )
}
