import { reactive } from 'vue'

export interface ConfirmOptions {
    title?: string
    message: string
    confirmLabel?: string
    cancelLabel?: string
    /** Красная кнопка подтверждения */
    danger?: boolean
}

interface DialogRequest {
    id: number
    options: ConfirmOptions
    resolve: (value: boolean) => void
}

const queue = reactive<DialogRequest[]>([])
let nextId = 1

/**
 * Показать confirm-диалог.
 * Возвращает true, если пользователь подтвердил, false — если отменил.
 * Несколько вызовов подряд выстраиваются в очередь.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
        queue.push({ id: nextId++, options, resolve })
    })
}

/** Вызывается DialogHost — резолвит активный диалог */
export function resolveDialog(id: number, value: boolean) {
    const idx = queue.findIndex((d) => d.id === id)
    if (idx === -1) return
    const [item] = queue.splice(idx, 1)
    item.resolve(value)
}

/** Для DialogHost */
export function useDialogQueue() {
    return queue
}