import { computed, reactive, ref, shallowReactive } from 'vue'
import { defineStore } from 'pinia'

import { getApp } from '@/applications/registry'
import { keepReachable, zoneToRect } from '@/system/geometry'
import { MAXIMIZED } from '@/system/layouts'
import type { Rect, Size, Zone } from '@/system/types'

export interface LaunchOptions {
    title?: string
    /** Пропсы для компонента приложения, например путь к файлу */
    props?: Record<string, unknown>
}

/**
 * Запущенный процесс и состояние его окна.
 * Экземпляры создаются только стором (через launch) и всегда реактивны.
 */
export class Process {
    title: string
    /** Положение и размер «плавающего» окна */
    bounds: Rect
    /** null означает плавающее окно, иначе окно занимает эту область экрана */
    placement: Zone | null = null
    minimized = false

    constructor(
        readonly pid: number,
        readonly appId: string,
        title: string,
        bounds: Rect,
        readonly minSize: Size,
        readonly props: Record<string, unknown>,
    ) {
        this.title = title
        this.bounds = bounds
    }

    /** Фактическое положение окна на экране */
    get rect(): Rect {
        const area = useProcessStore().workArea
        return this.placement ? zoneToRect(this.placement, area) : keepReachable(this.bounds, area)
    }

    get isFocused() : boolean {
        return useProcessStore().focusedPid === this.pid
    }

    get isMaximized() {
        const p = this.placement
        return !!p && p.w === 1 && p.h === 1
    }

    get zIndex() {
        return useProcessStore().zIndexOf(this.pid)
    }

    focus() {
        useProcessStore().focus(this.pid)
    }

    close() {
        useProcessStore().close(this.pid)
    }

    minimize() {
        useProcessStore().minimize(this.pid)
    }

    snap(zone: Zone) {
        this.placement = { ...zone }
        this.focus()
    }

    maximize() {
        this.snap(MAXIMIZED.zones[0]!)
    }

    /** Вернуть из прилипшего или развёрнутого состояния */
    unsnap() {
        this.placement = null
    }

    toggleMaximize() {
        if (this.isMaximized) this.unsnap()
        else this.maximize()
    }

    setBounds(rect: Rect) {
        this.bounds = { ...rect }
    }

    setTitle(title: string) {
        this.title = title
    }
}

export const useProcessStore : any  = defineStore('processes', () => {
    /** В порядке запуска (так они стоят на панели задач) */
    const processes = shallowReactive<Process[]>([])
    /** Порядок наложения окон: последний pid сверху */
    const stack = ref<number[]>([])
    const focusedPid = ref<number | null>(null)
    const workArea = reactive({ left: 0, top: 0, width: 0, height: 0 })

    let nextPid = 1

    const get = (pid: number) => processes.find((p) => p.pid === pid)
    const focused = computed(() => (focusedPid.value === null ? undefined : get(focusedPid.value)))
    const zIndexOf = (pid: number) => stack.value.indexOf(pid) + 1

    function focus(pid: number) {
        const process = get(pid)
        if (!process) return

        process.minimized = false
        focusedPid.value = pid

        if (stack.value[stack.value.length - 1] !== pid) {
            stack.value = [...stack.value.filter((id) => id !== pid), pid]
        }
    }

    /** Клик по пустому рабочему столу */
    function blur() {
        focusedPid.value = null
    }

    /** Отдать фокус самому верхнему видимому окну */
    function focusTopmost() {
        const pid = [...stack.value].reverse().find((id) => !get(id)?.minimized)
        focusedPid.value = pid ?? null
    }

    function launch(appId: string, options: LaunchOptions = {}): Process | undefined {
        const app = getApp(appId)
        if (!app) {
            console.warn(`Приложение «${appId}» не зарегистрировано`)
            return
        }

        if (app.singleInstance) {
            const running = processes.find((p) => p.appId === appId)
            if (running) {
                focus(running.pid)
                return running
            }
        }

        // Новые окна открываются «лесенкой» и помещаются в экран
        const offset = (processes.length % 8) * 28
        const width = Math.min(app.size.width, workArea.width || app.size.width)
        const height = Math.min(app.size.height, workArea.height || app.size.height)
        const bounds = {
            x: Math.max(0, Math.min(120 + offset, workArea.width - width)),
            y: Math.max(0, Math.min(60 + offset, workArea.height - height)),
            width,
            height,
        }

        const process = reactive(
            new Process(
                nextPid++,
                appId,
                options.title ?? app.title,
                bounds,
                app.minSize ?? { width: 320, height: 200 },
                options.props ?? {},
            ),
        ) as Process

        processes.push(process)
        focus(process.pid)
        return process
    }

    function close(pid: number) {
        const index = processes.findIndex((p) => p.pid === pid)
        if (index === -1) return

        const wasFocused = focusedPid.value === pid
        processes.splice(index, 1)
        stack.value = stack.value.filter((id) => id !== pid)
        if (wasFocused) focusTopmost()
    }

    function minimize(pid: number) {
        const process = get(pid)
        if (!process) return

        process.minimized = true
        if (focusedPid.value === pid) focusTopmost()
    }

    /** Клик по значку на панели задач */
    function toggleFromTaskbar(pid: number) {
        if (focusedPid.value === pid) minimize(pid)
        else focus(pid)
    }

    let hiddenByShowDesktop: number[] = []

    /** Свернуть всё, а повторным вызовом вернуть как было */
    function toggleShowDesktop() {
        const visible = stack.value.filter((id) => !get(id)?.minimized)

        if (visible.length) {
            hiddenByShowDesktop = visible
            visible.forEach(minimize)
        } else {
            hiddenByShowDesktop.forEach(focus)
            hiddenByShowDesktop = []
        }
    }

    return {
        processes,
        stack,
        focusedPid,
        focused,
        workArea,
        get,
        zIndexOf,
        focus,
        blur,
        launch,
        close,
        minimize,
        toggleFromTaskbar,
        toggleShowDesktop,
    }
})
