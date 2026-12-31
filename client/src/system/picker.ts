import type { Scope } from '@/api/api'
import { useProcessStore } from '@/stores/processes'

export interface PickOptions {
    /** open — выбрать файл; save — выбрать место + имя; directory — выбрать папку */
    mode: 'open' | 'save' | 'directory'
    scope?: Scope
    initialPath?: string
    suggestedName?: string
    title?: string
}

export interface PickResult {
    path: string
    scope: Scope
}

type Resolver = (result: PickResult | null) => void

/** pid процесса-проводника → резолвер его «диалога» */
const pending = new Map<number, Resolver>()

/**
 * Открыть проводник в режиме выбора файла.
 * Возвращает выбранный путь или null, если пользователь отменил.
 */
export function pickFile(options: PickOptions): Promise<PickResult | null> {
    const processes = useProcessStore()
    const proc = processes.launch('explorer', { props: { pick: options } })
    if (!proc) return Promise.resolve(null)

    return new Promise<PickResult | null>((resolve) => {
        pending.set(proc.pid, resolve)
    })
}

/**
 * Вызывается проводником, когда пользователь подтвердил выбор или закрыл окно.
 * Повторный вызов для того же pid — no-op.
 */
export function completePick(pid: number, result: PickResult | null) {
    const resolve = pending.get(pid)
    if (!resolve) return
    pending.delete(pid)
    resolve(result)
}