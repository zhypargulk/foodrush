import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { ToastContext, type ShowToast, type ToastAction } from './toastContext'

type Toast = { id: number; message: string; action?: ToastAction }
const LIFETIME_MS = 3500

/** Short confirmations ("Добавлено в корзину") in the corner; announced to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), [])
  const show = useCallback<ShowToast>(
    (message, action) => {
      const id = ++nextId.current
      setToasts((all) => [...all.slice(-2), { id, message, action }]) // at most three at once
      setTimeout(() => dismiss(id), LIFETIME_MS)
    },
    [dismiss],
  )

  return (
    <ToastContext value={useMemo(() => show, [show])}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:items-end">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto flex w-full max-w-sm animate-slide-in items-center gap-3 rounded-2xl bg-stone-900 px-4 py-3 text-sm text-white shadow-xl ring-1 ring-white/10"
          >
            <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-green-500 text-xs font-bold text-stone-900">
              ✓
            </span>
            <span className="flex-1">{toast.message}</span>
            {toast.action && (
              <Link to={toast.action.to} onClick={() => dismiss(toast.id)} className="shrink-0 font-semibold text-brand-200 hover:text-white">
                {toast.action.label}
              </Link>
            )}
            <button type="button" aria-label="Закрыть уведомление" onClick={() => dismiss(toast.id)} className="shrink-0 rounded-md px-1 text-stone-400 hover:text-white">
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext>
  )
}
