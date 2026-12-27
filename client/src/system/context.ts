import { inject, type InjectionKey } from 'vue'
import type { Process } from '@/stores/processes'

export const PROCESS_KEY: InjectionKey<Process> = Symbol('process')

/** Доступ к своему процессу изнутри любого компонента приложения */
export function useProcess(): Process {
    const process = inject(PROCESS_KEY)
    if (!process) throw new Error('useProcess() можно вызывать только внутри окна приложения')
    return process
}
