<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useProcessStore } from '@/stores/processes'
import { useSnapStore } from '@/stores/snap'
import { zoneToRect } from '@/system/geometry'
import { getZone } from '@/system/layouts'
import LayoutPicker from './LayoutPicker.vue'
import ProcessHost from './ProcessHost.vue'
import SnapAssist from './SnapAssist.vue'

const processes = useProcessStore()
const snap = useSnapStore()
const root = ref<HTMLElement | null>(null)

const previewStyle = computed(() => {
    const zone = snap.preview && getZone(snap.preview)
    if (!zone) return null
    const r = zoneToRect(zone, processes.workArea)
    return {
        left: `${r.x}px`,
        top: `${r.y}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
        // сразу под перетаскиваемым (верхним) окном
        zIndex: processes.stack.length - 1,
    }
})

// Размер рабочей области берём из DOM: высота панели задач нигде не захардкожена
const measure = () => {
    const box = root.value?.getBoundingClientRect()
    if (!box) return
    Object.assign(processes.workArea, { left: box.left, top: box.top, width: box.width, height: box.height })
}

let observer: ResizeObserver | undefined

onMounted(() => {
    measure()
    observer = new ResizeObserver(measure)
    observer.observe(root.value!)
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
    <div ref="root" class="window-manager" @pointerdown.self="processes.blur()">
        <ProcessHost v-for="p in processes.processes" :key="p.pid" :process="p" />

        <div v-if="previewStyle" class="snap-preview" :style="previewStyle" />

        <Transition name="picker">
            <LayoutPicker v-if="snap.pickerVisible" class="window-manager__picker" :active="snap.preview" />
        </Transition>

        <SnapAssist v-if="snap.assistTarget" />
    </div>
</template>

<style scoped lang="scss">
.window-manager {
    position: absolute;
    inset: 0;
    overflow: hidden;
    /* свой контекст наложения: окна никогда не перекроют панель задач и меню «Пуск» */
    isolation: isolate;
    z-index: 0;

    &__picker {
        position: absolute;
        top: 8px;
        left: 50%;
        translate: -50% 0;
        z-index: 10000;
    }
}

.snap-preview {
    position: absolute;
    pointer-events: none;
    border: 8px solid transparent;
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.18) padding-box;
    backdrop-filter: blur(6px);
    transition: left 0.15s, top 0.15s, width 0.15s, height 0.15s;
}

.picker-enter-active,
.picker-leave-active {
    transition: opacity 0.15s, transform 0.15s;
}

.picker-enter-from,
.picker-leave-to {
    opacity: 0;
    transform: translateY(-16px);
}

@media (prefers-reduced-motion: reduce) {

    .snap-preview,
    .picker-enter-active,
    .picker-leave-active {
        transition: none;
    }
}
</style>
