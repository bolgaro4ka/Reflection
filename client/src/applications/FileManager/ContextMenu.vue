<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import type { MenuItem } from './utils'

const props = defineProps<{
    x: number
    y: number
    items: MenuItem[]
}>()

const emit = defineEmits<{ close: [] }>()
const menuRef = ref<HTMLElement | null>(null)
const pos = ref({ x: props.x, y: props.y })

onMounted(() => {
    const el = menuRef.value
    if (el) {
        const rect = el.getBoundingClientRect()
        let x = props.x
        let y = props.y
        if (x + rect.width > window.innerWidth) x = window.innerWidth - rect.width - 8
        if (y + rect.height > window.innerHeight) y = window.innerHeight - rect.height - 8
        pos.value = { x: Math.max(4, x), y: Math.max(4, y) }
    }
    document.addEventListener('mousedown', onDocClick, true)
    document.addEventListener('keydown', onKey)
})

onUnmounted(() => {
    document.removeEventListener('mousedown', onDocClick, true)
    document.removeEventListener('keydown', onKey)
})

function onDocClick(e: MouseEvent) {
    if (menuRef.value && !menuRef.value.contains(e.target as Node)) emit('close')
}
function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') emit('close')
}

function run(item: MenuItem) {
    if (item.disabled) return
    item.action?.()
    emit('close')
}
</script>

<template>
    <Teleport to="body">
        <div
            ref="menuRef"
            class="ctx"
            :style="{ left: pos.x + 'px', top: pos.y + 'px' }"
            @contextmenu.prevent
        >
            <template v-for="(item, i) in items" :key="i">
                <div v-if="item.divider" class="ctx__divider" />
                <button
                    v-else
                    class="ctx__item"
                    :class="{
                        'ctx__item--danger': item.danger,
                        'ctx__item--disabled': item.disabled,
                    }"
                    :disabled="item.disabled"
                    @click="run(item)"
                >
                    <span class="ctx__icon">{{ item.icon ?? '' }}</span>
                    <span class="ctx__label">{{ item.label }}</span>
                    <span v-if="item.shortcut" class="ctx__shortcut">{{ item.shortcut }}</span>
                </button>
            </template>
        </div>
    </Teleport>
</template>

<style scoped lang="scss">
.ctx {
    position: fixed;
    z-index: 10000;
    min-width: 200px;
    padding: 4px;
    background: #2a2a2a;
    border: 1px solid #444;
    border-radius: 6px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
    font-size: 13px;
    color: #e3e3e3;
}
.ctx__divider {
    height: 1px;
    margin: 4px 0;
    background: #3d3d3d;
}
.ctx__item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 10px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    text-align: left;
    font: inherit;

    &:hover:not(:disabled) { background: #3d5a80; }
    &--danger { color: #ff8a80; }
    &--danger:hover:not(:disabled) { background: #5a2a2a; }
    &--disabled { opacity: 0.4; cursor: default; }
}
.ctx__icon { width: 18px; text-align: center; flex-shrink: 0; }
.ctx__label { flex: 1; }
.ctx__shortcut { color: #888; font-size: 11px; }
</style>