import { Dialog } from '../../components/Dialog'

/** Scenario C: a dish from another restaurant while the cart is not empty (section 10.1). */
export function SwitchRestaurantDialog({
  currentRestaurant,
  onConfirm,
  onCancel,
  pending,
}: {
  currentRestaurant: string | null
  onConfirm: () => void
  onCancel: () => void
  pending: boolean
}) {
  return (
    <Dialog open={currentRestaurant !== null} onClose={onCancel} title="Начать новую корзину?">
      <p className="text-stone-600">
        В одном заказе могут быть блюда только из одного ресторана. Очистить корзину из «{currentRestaurant}» и добавить блюдо?
      </p>
      <div className="mt-6 flex justify-end gap-3">
        <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
          Нет, оставить
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className="rounded-lg bg-brand-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700 disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? 'Добавляем…' : 'Да, очистить и добавить'}
        </button>
      </div>
    </Dialog>
  )
}
