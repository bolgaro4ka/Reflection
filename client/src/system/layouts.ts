import type { SnapTarget, Zone } from './types'

export interface SnapLayout {
    id: string
    zones: Zone[]
}

const zone = (x: number, y: number, w: number, h: number): Zone => ({ x, y, w, h })
const third = 1 / 3

/** «Развернуть на весь экран» это тоже раскладка из одной ячейки */
export const MAXIMIZED: SnapLayout = { id: 'full', zones: [zone(0, 0, 1, 1)] }

/** Шаблоны в панели выбора. Чтобы добавить свой, достаточно дописать элемент */
export const SNAP_LAYOUTS: SnapLayout[] = [
    { id: 'halves', zones: [zone(0, 0, 0.5, 1), zone(0.5, 0, 0.5, 1)] },
    { id: 'wide-left', zones: [zone(0, 0, 2 * third, 1), zone(2 * third, 0, third, 1)] },
    { id: 'thirds', zones: [zone(0, 0, third, 1), zone(third, 0, third, 1), zone(2 * third, 0, third, 1)] },
    { id: 'main-stack', zones: [zone(0, 0, 0.5, 1), zone(0.5, 0, 0.5, 0.5), zone(0.5, 0.5, 0.5, 0.5)] },
    { id: 'grid', zones: [zone(0, 0, 0.5, 0.5), zone(0.5, 0, 0.5, 0.5), zone(0, 0.5, 0.5, 0.5), zone(0.5, 0.5, 0.5, 0.5)] },
    { id: 'center', zones: [zone(0, 0, 0.25, 1), zone(0.25, 0, 0.5, 1), zone(0.75, 0, 0.25, 1)] },
]

export const getLayout = (id: string) =>
    id === MAXIMIZED.id ? MAXIMIZED : SNAP_LAYOUTS.find((layout) => layout.id === id)

export const getZone = (target: SnapTarget) => getLayout(target.layoutId)?.zones[target.zoneIndex]
