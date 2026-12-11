import { createContext, useContext } from 'react'

export type ToastAction = { label: string; to: string }
export type ShowToast = (message: string, action?: ToastAction) => void

export const ToastContext = createContext<ShowToast | null>(null)

/** Shows a short confirmation; needs <ToastProvider> (it lives in Layout). */
export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast must be used inside <ToastProvider>')
  return show
}
