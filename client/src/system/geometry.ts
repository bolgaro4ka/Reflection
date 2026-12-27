import type { Point, Rect, ResizeDir, Size, SnapTarget, Zone } from './types'

export const HEADER_HEIGHT = 32
/** Сколько пикселей окна всегда остаётся на экране по горизонтали */
const VISIBLE_PART = 80
/** Насколько близко к краю нужно поднести курсор */
export const EDGE = 12
/** Размер угловой области для четвертинок */
const CORNER = 80

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** Округляем края, а не размеры, чтобы между соседними ячейками не было щелей */
export function zoneToRect(zone: Zone, area: Size): Rect {
    const x = Math.round(zone.x * area.width)
    const y = Math.round(zone.y * area.height)

    return {
        x,
        y,
        width: Math.round((zone.x + zone.w) * area.width) - x,
        height: Math.round((zone.y + zone.h) * area.height) - y,
    }
}

/** Не даёт «потерять» окно: шапка всегда достижима мышью */
export function keepReachable(rect: Rect, area: Size): Rect {
    if (!area.width || !area.height) return { ...rect }

    return {
        ...rect,
        x: clamp(rect.x, VISIBLE_PART - rect.width, area.width - VISIBLE_PART),
        y: clamp(rect.y, 0, Math.max(0, area.height - HEADER_HEIGHT)),
    }
}

/** Куда прилипнет окно, если отпустить курсор в этой точке */
export function detectEdgeSnap(p: Point, area: Size): SnapTarget | null {
    const left = p.x <= EDGE
    const right = p.x >= area.width - EDGE
    const top = p.y <= EDGE

    // Углы -> четверти (ячейки раскладки grid: 0 1 / 2 3)
    if ((left || right) && p.y <= CORNER) return { layoutId: 'grid', zoneIndex: left ? 0 : 1 }
    if ((left || right) && p.y >= area.height - CORNER) return { layoutId: 'grid', zoneIndex: left ? 2 : 3 }
    if (top && p.x <= CORNER) return { layoutId: 'grid', zoneIndex: 0 }
    if (top && p.x >= area.width - CORNER) return { layoutId: 'grid', zoneIndex: 1 }

    if (left) return { layoutId: 'halves', zoneIndex: 0 }
    if (right) return { layoutId: 'halves', zoneIndex: 1 }
    if (top) return { layoutId: 'full', zoneIndex: 0 }

    return null
}

export function resizeRect(start: Rect, dir: ResizeDir, dx: number, dy: number, min: Size, area: Size): Rect {
    const rect = { ...start }
    const bottom = start.y + start.height

    if (dir.includes('e')) {
        rect.width = Math.max(min.width, start.width + dx)
    }
    if (dir.includes('w')) {
        rect.width = Math.max(min.width, start.width - dx)
        rect.x = start.x + start.width - rect.width
    }
    if (dir.includes('s')) {
        rect.height = Math.max(min.height, Math.min(area.height - start.y, start.height + dy))
    }
    if (dir.includes('n')) {
        // Верхний край не уходит выше экрана
        rect.height = Math.max(min.height, Math.min(bottom, start.height - dy))
        rect.y = bottom - rect.height
    }

    return rect
}
