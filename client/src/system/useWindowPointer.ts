import { onBeforeUnmount, ref } from 'vue'

import { useProcessStore, type Process } from '@/stores/processes'
import { useSnapStore } from '@/stores/snap'
import { detectEdgeSnap, EDGE, resizeRect } from './geometry'
import type { Point, Rect, ResizeDir, SnapTarget } from './types'

/** Сдвиг, после которого нажатие считается перетаскиванием (чтобы не ломать dblclick) */
const DRAG_THRESHOLD = 4
/** Расстояние от верха, на котором выезжает панель шаблонов */
const PICKER_TRIGGER = 48

interface SessionHandlers {
    move: (dx: number, dy: number, e: PointerEvent) => void
    end: (cancelled: boolean) => void
}

/** Перетаскивание и изменение размера окна */
export function useWindowPointer(process: Process) {
    const processes = useProcessStore()
    const snap = useSnapStore()
    const isInteracting = ref(false)

    let stop: ((cancelled: boolean) => void) | null = null

    function startSession(e: PointerEvent, handlers: SessionHandlers) {
        stop?.(true)

        const el = e.currentTarget as HTMLElement
        const { clientX, clientY, pointerId } = e
        // Захват указателя: события не теряются над iframe и за пределами окна браузера
        el.setPointerCapture(pointerId)

        const onMove = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return
            // Страховка от «залипания», если pointerup потерялся
            if (ev.buttons === 0) return stop?.(false)
            handlers.move(ev.clientX - clientX, ev.clientY - clientY, ev)
        }
        const onUp = (ev: PointerEvent) => ev.pointerId === pointerId && stop?.(false)
        const onCancel = () => stop?.(true)
        const onKey = (ev: KeyboardEvent) => {
            if (ev.key === 'Escape') stop?.(true)
        }

        el.addEventListener('pointermove', onMove)
        el.addEventListener('pointerup', onUp)
        el.addEventListener('pointercancel', onCancel)
        window.addEventListener('blur', onCancel)
        window.addEventListener('keydown', onKey, true)

        stop = (cancelled) => {
            stop = null
            el.removeEventListener('pointermove', onMove)
            el.removeEventListener('pointerup', onUp)
            el.removeEventListener('pointercancel', onCancel)
            window.removeEventListener('blur', onCancel)
            window.removeEventListener('keydown', onKey, true)
            if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId)

            isInteracting.value = false
            handlers.end(cancelled)
        }
    }

    const toLocal = (e: PointerEvent): Point => ({
        x: e.clientX - processes.workArea.left,
        y: e.clientY - processes.workArea.top,
    })

    function updateSnapTarget(e: PointerEvent) {
        const point = toLocal(e)
        const under = document.elementFromPoint(e.clientX, e.clientY)
        const overPicker = !!under?.closest('[data-snap-picker]')
        const cell = under?.closest<HTMLElement>('[data-layout]')
        const edge = detectEdgeSnap(point, processes.workArea)

        const nearTopCenter =
            point.y <= PICKER_TRIGGER && point.x > EDGE && point.x < processes.workArea.width - EDGE
        snap.pickerVisible = nearTopCenter || overPicker

        if (cell) {
            snap.preview = { layoutId: cell.dataset.layout!, zoneIndex: Number(cell.dataset.zone) }
        } else {
            snap.preview = overPicker ? null : edge
        }
    }

    function startDrag(e: PointerEvent) {
        if (e.button !== 0 || (e.target as HTMLElement).closest('.win-controls')) return
        process.focus()

        const originalBounds = { ...process.bounds }
        const originalPlacement = process.placement
        let start: Rect = process.rect
        let shift: Point = { x: 0, y: 0 }
        let moved = false

        startSession(e, {
            move(dx, dy, ev) {
                if (!moved) {
                    if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return
                    moved = true
                    isInteracting.value = true

                    // Прилипшее окно при перетаскивании возвращает свой размер под курсором
                    if (process.placement) {
                        const point = toLocal(ev)
                        const ratio = (point.x - start.x) / start.width
                        const { width, height } = process.bounds
                        start = { x: point.x - width * ratio, y: start.y, width, height }
                        shift = { x: dx, y: dy }
                        process.unsnap()
                    }
                }

                process.setBounds({ ...start, x: start.x + dx - shift.x, y: start.y + dy - shift.y })
                // Сохраняем уже ограниченные координаты
                process.setBounds(process.rect)
                updateSnapTarget(ev)
            },
            end(cancelled) {
                const target: SnapTarget | null = snap.preview
                snap.endDrag()
                if (!moved) return

                if (cancelled) {
                    process.setBounds(originalBounds)
                    process.placement = originalPlacement
                } else if (target) {
                    // «Восстановить» вернёт окно туда, где оно было до перетаскивания
                    process.setBounds(originalBounds)
                    snap.apply(process.pid, target)
                }
            },
        })
    }

    function startResize(dir: ResizeDir, e: PointerEvent) {
        if (e.button !== 0) return
        e.preventDefault()
        process.focus()

        const originalBounds = { ...process.bounds }
        const originalPlacement = process.placement
        const start = process.rect

        startSession(e, {
            move(dx, dy) {
                isInteracting.value = true
                process.unsnap()
                process.setBounds(resizeRect(start, dir, dx, dy, process.minSize, processes.workArea))
            },
            end(cancelled) {
                if (!cancelled) return
                process.setBounds(originalBounds)
                process.placement = originalPlacement
            },
        })
    }

    onBeforeUnmount(() => stop?.(true))

    return { isInteracting, startDrag, startResize }
}
