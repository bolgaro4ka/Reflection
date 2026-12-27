import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import { getLayout, getZone } from '@/system/layouts'
import type { SnapTarget } from '@/system/types'
import { useProcessStore } from './processes'

interface Assist {
    layoutId: string
    /** Какие ячейки уже заняты */
    filled: number[]
    placed: number[]
}

/** Временное состояние прилипания: превью, панель шаблонов и помощник заполнения */
export const useSnapStore = defineStore('snap', () => {
    const processStore = useProcessStore()

    const preview = shallowRef<SnapTarget | null>(null)
    const pickerVisible = ref(false)
    const assist = shallowRef<Assist | null>(null)

    const candidates = computed(() =>
        processStore.processes.filter((p : any) => !assist.value?.placed.includes(p.pid)),
    )

    /** Следующая свободная ячейка, в которой предлагаем выбрать окно */
    const assistTarget = computed<SnapTarget | null>(() => {
        const state = assist.value
        if (!state || !candidates.value.length) return null

        const zones = getLayout(state.layoutId)?.zones ?? []
        const zoneIndex = zones.findIndex((_, i) => !state.filled.includes(i))
        return zoneIndex === -1 ? null : { layoutId: state.layoutId, zoneIndex }
    })

    function apply(pid: number, target: SnapTarget) {
        const zone = getZone(target)
        const process = processStore.get(pid)
        if (!zone || !process) return

        process.snap(zone)
        setAssist({ layoutId: target.layoutId, filled: [target.zoneIndex], placed: [pid] })
    }

    /** Помощник сохраняется, только если есть что и куда поставить прямо сейчас */
    function setAssist(next: Assist) {
        const hasFreeZone = next.filled.length < (getLayout(next.layoutId)?.zones.length ?? 0)
        const hasWindow = processStore.processes.some((p : any) => !next.placed.includes(p.pid))
        assist.value = hasFreeZone && hasWindow ? next : null
    }

    function fill(pid: number) {
        const target = assistTarget.value
        const state = assist.value
        if (!target || !state) return

        processStore.get(pid)?.snap(getZone(target)!)
        setAssist({
            layoutId: state.layoutId,
            filled: [...state.filled, target.zoneIndex],
            placed: [...state.placed, pid],
        })
    }

    function dismissAssist() {
        assist.value = null
    }

    function endDrag() {
        preview.value = null
        pickerVisible.value = false
    }

    return { preview, pickerVisible, assist, assistTarget, candidates, apply, fill, dismissAssist, endDrag }
})
