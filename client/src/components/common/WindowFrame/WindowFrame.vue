<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted } from 'vue'

interface Props {
    title?: string
    initialWidth?: number
    initialHeight?: number
    initialX?: number
    initialY?: number
    minWidth?: number
    minHeight?: number
    zIndex?: number
    isActive?: boolean
}

const props = withDefaults(defineProps<Props>(), {
    title: 'Приложение',
    initialWidth: 640,
    initialHeight: 420,
    initialX: 120,
    initialY: 80,
    minWidth: 320,
    minHeight: 200,
    zIndex: 10,
    isActive: true
})

const emit = defineEmits<{
    (e: 'close'): void
    (e: 'minimize'): void
    (e: 'focus'): void
}>()

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const resizeDirs: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

const windowRef = ref<HTMLElement | null>(null)
const isMaximized = ref(false)

// Текущие координаты и размеры окна
const rect = reactive({
    x: props.initialX,
    y: props.initialY,
    width: props.initialWidth,
    height: props.initialHeight
})

// Сохранённые координаты до разворачивания на весь экран
const prevRect = reactive({ ...rect })

// Состояние перетаскивания и ресайза
const action = reactive({
    type: null as 'drag' | 'resize' | null,
    dir: '' as ResizeDir | '',
    startX: 0,
    startY: 0,
    startLeft: 0,
    startTop: 0,
    startWidth: 0,
    startHeight: 0
})

const TASKBAR_HEIGHT = 40 // Высота вашей нижней панели задач

// Переключение режима «Развернуть / Восстановить»
const toggleMaximize = () => {
    if (!isMaximized.value) {
        Object.assign(prevRect, rect)
        rect.x = 0
        rect.y = 0
        rect.width = window.innerWidth
        rect.height = window.innerHeight - TASKBAR_HEIGHT
        isMaximized.value = true
    } else {
        Object.assign(rect, prevRect)
        isMaximized.value = false
    }
}

// Начало перетаскивания за шапку (без изменений)
const startDrag = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('.win-controls')) return
    emit('focus')

    if (isMaximized.value) return

    action.type = 'drag'
    action.startX = e.clientX
    action.startY = e.clientY
    action.startLeft = rect.x
    action.startTop = rect.y
}

// Начало изменения размера за любую из 8 зон
const startResize = (dir: ResizeDir, e: PointerEvent) => {
    e.stopPropagation()
    e.preventDefault() // Запрещаем выделение текста при растягивании
    emit('focus')
    if (isMaximized.value) return

    action.type = 'resize'
    action.dir = dir
    action.startX = e.clientX
    action.startY = e.clientY
    action.startLeft = rect.x
    action.startTop = rect.y
    action.startWidth = rect.width
    action.startHeight = rect.height
}

const onPointerMove = (e: PointerEvent) => {
    if (!action.type) return

    // Защита от залипания: если кнопка мыши уже не зажата — сразу сбрасываем
    if (e.buttons === 0) {
        onPointerUp()
        return
    }

    if (action.type === 'drag') {
        const dx = e.clientX - action.startX
        const dy = e.clientY - action.startY

        const maxY = window.innerHeight - TASKBAR_HEIGHT - 32
        rect.x = Math.max(-rect.width + 80, Math.min(window.innerWidth - 80, action.startLeft + dx))
        rect.y = Math.max(0, Math.min(maxY, action.startTop + dy))
    }

    if (action.type === 'resize') {
        const dx = e.clientX - action.startX
        const dy = e.clientY - action.startY
        const dir = action.dir

        // Право
        if (dir.includes('e')) {
            rect.width = Math.max(props.minWidth, action.startWidth + dx)
        }

        // Низ
        if (dir.includes('s')) {
            const maxHeight = window.innerHeight - TASKBAR_HEIGHT - action.startTop
            rect.height = Math.min(maxHeight, Math.max(props.minHeight, action.startHeight + dy))
        }

        // Лево (меняем ширину и сдвигаем X)
        if (dir.includes('w')) {
            const newWidth = Math.max(props.minWidth, action.startWidth - dx)
            rect.x = action.startLeft + (action.startWidth - newWidth)
            rect.width = newWidth
        }

        // Верх (меняем высоту и сдвигаем Y, не заходя выше 0)
        if (dir.includes('n')) {
            const clampedDy = Math.max(-action.startTop, dy)
            const newHeight = Math.max(props.minHeight, action.startHeight - clampedDy)
            rect.y = action.startTop + (action.startHeight - newHeight)
            rect.height = newHeight
        }
    }
}

const onPointerUp = () => {
    action.type = null
    action.dir = ''
}

const onWindowResize = () => {
    if (isMaximized.value) {
        rect.width = window.innerWidth
        rect.height = window.innerHeight - TASKBAR_HEIGHT
    }
}

onMounted(() => {
    document.addEventListener('pointermove', onPointerMove)
    document.addEventListener('pointerup', onPointerUp)
    window.addEventListener('blur', onPointerUp)
    window.addEventListener('resize', onWindowResize)
})

onUnmounted(() => {
    document.removeEventListener('pointermove', onPointerMove)
    document.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('blur', onPointerUp)
    window.removeEventListener('resize', onWindowResize)
})
</script>

<template>
    <div ref="windowRef" class="os-window" :class="{ 'is-maximized': isMaximized, 'is-active': isActive }" :style="{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        zIndex: zIndex
    }" @pointerdown="emit('focus')" @dragstart.prevent>
        <!-- 8 зон по периметру окна для изменения размера -->
        <template v-if="!isMaximized">
            <div v-for="dir in resizeDirs" :key="dir" class="os-window__resizer" :class="`is-${dir}`"
                @pointerdown="startResize(dir, $event)" />
        </template>

        <!-- Шапка окна -->
        <div class="os-window__header" @pointerdown="startDrag" @dblclick="toggleMaximize">
            <div class="os-window__title">
                <slot name="icon" />
                <span>{{ title }}</span>
            </div>

            <div class="win-controls">
                <button class="win-btn" title="Свернуть" @click.stop="emit('minimize')">
                    <svg viewBox="0 0 12 12">
                        <rect y="5" width="10" height="1" x="1" fill="currentColor" />
                    </svg>
                </button>

                <button class="win-btn" :title="isMaximized ? 'Восстановить' : 'Развернуть'"
                    @click.stop="toggleMaximize">
                    <svg v-if="!isMaximized" viewBox="0 0 12 12">
                        <rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1" />
                    </svg>
                    <svg v-else viewBox="0 0 12 12">
                        <path d="M3.5 3.5V1.5H10.5V8.5H8.5M1.5 3.5H8.5V10.5H1.5V3.5Z" fill="none" stroke="currentColor"
                            stroke-width="1" />
                    </svg>
                </button>

                <button class="win-btn win-btn--close" title="Закрыть" @click.stop="emit('close')">
                    <svg viewBox="0 0 12 12">
                        <path d="M2 2L10 10M10 2L2 10" stroke="currentColor" stroke-width="1.2" />
                    </svg>
                </button>
            </div>
        </div>

        <!-- Содержимое программы -->
        <div class="os-window__body">
            <slot />
        </div>
    </div>
</template>

<style scoped lang="scss">
.os-window {
    position: fixed;
    display: flex;
    flex-direction: column;
    background-color: #1f1f1f;
    border: 1px solid #383838;
    border-radius: 8px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
    color: #ffffff;

    &.is-active {
        border-color: #525252;
        box-shadow: 0 18px 48px rgba(0, 0, 0, 0.75);
    }

    &.is-maximized {
        border-radius: 0;
        border: none;
    }

    &__header {
        height: 32px;
        min-height: 32px;
        background-color: #2b2b2b;
        border-radius: 7px 7px 0 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-left: 12px;
        user-select: none;
        cursor: default;
    }

    &.is-maximized &__header {
        border-radius: 0;
    }

    &__title {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12px;
        font-weight: 400;
        color: #e3e3e3;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    &__body {
        flex: 1;
        overflow: auto;
        position: relative;
        background-color: #191919;
        border-radius: 0 0 7px 7px;
    }

    &.is-maximized &__body {
        border-radius: 0;
    }

    /* 8 невидимых ручек ресайза по краям и углам */
    &__resizer {
        position: absolute;
        z-index: 5;
        user-select: none;

        &.is-n {
            top: -4px;
            left: 6px;
            right: 6px;
            height: 7px;
            cursor: ns-resize;
        }

        &.is-s {
            bottom: -4px;
            left: 6px;
            right: 6px;
            height: 7px;
            cursor: ns-resize;
        }

        &.is-e {
            right: -4px;
            top: 6px;
            bottom: 6px;
            width: 7px;
            cursor: ew-resize;
        }

        &.is-w {
            left: -4px;
            top: 6px;
            bottom: 6px;
            width: 7px;
            cursor: ew-resize;
        }

        &.is-nw {
            top: -5px;
            left: -5px;
            width: 12px;
            height: 12px;
            cursor: nwse-resize;
            z-index: 6;
        }

        &.is-ne {
            top: -5px;
            right: -5px;

            width: 12px;
            height: 12px;
            cursor: nesw-resize;
            z-index: 6;
        }

        &.is-sw {
            bottom: -5px;
            left: -5px;
            width: 12px;
            height: 12px;
            cursor: nesw-resize;
            z-index: 6;
        }

        &.is-se {
            bottom: -5px;
            right: -5px;
            width: 12px;
            height: 12px;
            cursor: nwse-resize;
            z-index: 6;
        }
    }
}

.win-controls {
    display: flex;
    height: 100%;

    .win-btn {
        width: 46px;
        height: 100%;
        border: none;
        background: transparent;
        color: #cccccc;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color 0.15s;

        svg {
            width: 12px;
            height: 12px;
        }

        &:hover {
            background-color: rgba(255, 255, 255, 0.08);
            color: #ffffff;
        }

        &--close {
            border-top-right-radius: 7px;

            &:hover {
                background-color: #e81123;
                color: #ffffff;
            }
        }
    }
}

.is-maximized .win-btn--close {
    border-top-right-radius: 0;
}
</style>