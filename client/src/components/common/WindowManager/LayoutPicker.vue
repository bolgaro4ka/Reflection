<script setup lang="ts">
import { SNAP_LAYOUTS } from '@/system/layouts'
import type { SnapTarget } from '@/system/types'

defineProps<{ active?: SnapTarget | null }>()
defineEmits<{ (e: 'select', target: SnapTarget): void }>()
</script>

<template>
    <div class="picker" data-snap-picker>
        <div v-for="layout in SNAP_LAYOUTS" :key="layout.id" class="picker__layout">
            <button v-for="(z, i) in layout.zones" :key="i" type="button" class="picker__zone"
                :class="{ 'is-active': active?.layoutId === layout.id && active.zoneIndex === i }"
                :data-layout="layout.id" :data-zone="i" :aria-label="`Раскладка ${layout.id}, область ${i + 1}`"
                :style="{
                    left: `${z.x * 100}%`,
                    top: `${z.y * 100}%`,
                    width: `${z.w * 100}%`,
                    height: `${z.h * 100}%`,
                }" @click.stop="$emit('select', { layoutId: layout.id, zoneIndex: i })" />
        </div>
    </div>
</template>

<style scoped lang="scss">
.picker {
    display: grid;
    grid-template-columns: repeat(3, 84px);
    gap: 8px;
    padding: 10px;
    background: #2b2b2b;
    border: 1px solid #454545;
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);

    &__layout {
        position: relative;
        height: 56px;
    }

    &__zone {
        position: absolute;
        /* прозрачная рамка создаёт зазор между ячейками */
        border: 2px solid transparent;
        border-radius: 5px;
        background: #5a5a5a padding-box;
        cursor: pointer;

        &:hover,
        &:focus-visible,
        &.is-active {
            background-color: #4cc2ff;
        }
    }
}
</style>
