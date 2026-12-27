export interface Point {
    x: number
    y: number
}

export interface Size {
    width: number
    height: number
}

export type Rect = Point & Size

/** Область экрана в долях рабочей зоны (0..1). Не зависит от разрешения */
export interface Zone {
    x: number
    y: number
    w: number
    h: number
}

/** Конкретная ячейка конкретной раскладки */
export interface SnapTarget {
    layoutId: string
    zoneIndex: number
}

export type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
