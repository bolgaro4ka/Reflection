<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AppIcon from '@/components/common/AppIcon/AppIcon.vue'
import { useProcessStore } from '@/stores/processes'
import { useSnapStore } from '@/stores/snap'
import { zoneToRect } from '@/system/geometry'
import { getZone } from '@/system/layouts'

const snap = useSnapStore()
const processes = useProcessStore()
const root = ref<HTMLElement | null>(null)

const style = computed(() => {
    if (!snap.assistTarget) return
    const r = zoneToRect(getZone(snap.assistTarget)!, processes.workArea)
    return { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` }
})

const onPointerDown = (e: PointerEvent) => {
    if (!root.value?.contains(e.target as Node)) snap.dismissAssist()
}
const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') snap.dismissAssist()
}

onMounted(() => {
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
})
onUnmounted(() => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('keydown', onKeyDown, true)
    snap.dismissAssist()
})
</script>

<template>
    <div v-if="snap.assistTarget" ref="root" class="assist" :style="style">
        <button v-for="p in snap.candidates" :key="p.pid" type="button" class="assist__item" @click="snap.fill(p.pid)">
            <AppIcon :app-id="p.appId" :size="28" />
            <span>{{ p.title }}</span>
        </button>
    </div>
</template>

<style scoped lang="scss">
.assist {
    position: absolute;
    z-index: 10001;
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    justify-content: center;
    gap: 12px;
    padding: 16px;
    overflow: auto;
    background: rgba(25, 25, 25, 0.85);
    backdrop-filter: blur(12px);

    &__item {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        width: 140px;
        padding: 16px 8px;
        border: 1px solid #454545;
        border-radius: 8px;
        background: #2b2b2b;
        color: #fff;
        cursor: pointer;

        &:hover,
        &:focus-visible {
            border-color: #4cc2ff;
        }
    }
}
</style>
