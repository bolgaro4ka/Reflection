<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from '@/components/common/AppIcon/AppIcon.vue'
import LayoutPicker from '@/components/common/WindowManager/LayoutPicker.vue'
import { useSnapStore } from '@/stores/snap'
import { useProcess } from '@/system/context'
import type { ResizeDir, SnapTarget } from '@/system/types'
import { useWindowPointer } from '@/system/useWindowPointer'

const resizeDirs: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

const process = useProcess()
const snap = useSnapStore()
const { isInteracting, startDrag, startResize } = useWindowPointer(process)

const style = computed(() => {
    const { x, y, width, height } = process.rect
    return {
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${height}px`,
        zIndex: process.zIndex,
    }
})

// Фокус клавиатуры следует за фокусом окна
const windowRef = ref<HTMLElement | null>(null)
let lastFocused: HTMLElement | null = null

const rememberFocus = (e: FocusEvent) => {
    lastFocused = e.target as HTMLElement
}

watch(
    [() => process.isFocused, windowRef],
    ([focused, el]) => {
        if (!el) return
        const active = document.activeElement as HTMLElement | null

        if (!focused) {
            if (active && el.contains(active)) active.blur()
        } else if (!el.contains(active)) {
            const target = lastFocused && el.contains(lastFocused) ? lastFocused : el
            target.focus({ preventScroll: true })
        }
    },
    { flush: 'post' },
)

// Меню раскладок при наведении на кнопку «Развернуть»
const flyoutOpen = ref(false)
let flyoutTimer: ReturnType<typeof setTimeout> | undefined

const setFlyout = (open: boolean) => {
    clearTimeout(flyoutTimer)
    flyoutTimer = setTimeout(() => (flyoutOpen.value = open), open ? 400 : 200)
}
const closeFlyout = () => {
    clearTimeout(flyoutTimer)
    flyoutOpen.value = false
}
const selectLayout = (target: SnapTarget) => {
    closeFlyout()
    snap.apply(process.pid, target)
}
const toggleMaximize = () => {
    closeFlyout()
    process.toggleMaximize()
}

onBeforeUnmount(() => clearTimeout(flyoutTimer))
</script>

<template>
    <div v-show="!process.minimized" ref="windowRef" class="os-window" tabindex="-1" role="dialog"
        :aria-label="process.title" :style="style" :class="{
            'is-maximized': process.isMaximized,
            'is-snapped': !!process.placement,
            'is-active': process.isFocused,
            'is-interacting': isInteracting,
        }" @pointerdown="process.focus()" @focusin="rememberFocus">
        <!-- 8 зон по периметру окна для изменения размера -->
        <template v-if="!process.isMaximized">
            <div v-for="dir in resizeDirs" :key="dir" class="os-window__resizer" :class="`is-${dir}`"
                @pointerdown.stop="startResize(dir, $event)" />
        </template>

        <!-- Шапка окна -->
        <div class="os-window__header" @pointerdown="startDrag" @dblclick="toggleMaximize" @dragstart.prevent>
            <div class="os-window__title">
                <slot name="icon">
                    <AppIcon :app-id="process.appId" />
                </slot>
                <p>{{ process.title }}</p>
            </div>

            <div class="win-controls" @dblclick.stop>
                <button class="win-btn" title="Свернуть" @click.stop="process.minimize()">
                    <svg viewBox="0 0 12 12">
                        <rect y="5" width="10" height="1" x="1" fill="currentColor" />
                    </svg>
                </button>

                <div class="win-maximize" @pointerenter="setFlyout(true)" @pointerleave="setFlyout(false)">
                    <button class="win-btn" :aria-label="process.isMaximized ? 'Восстановить' : 'Развернуть'"
                        @click.stop="toggleMaximize">
                        <svg v-if="!process.isMaximized" viewBox="0 0 12 12">
                            <rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1" />
                        </svg>
                        <svg v-else viewBox="0 0 12 12">
                            <path d="M3.5 3.5V1.5H10.5V8.5H8.5M1.5 3.5H8.5V10.5H1.5V3.5Z" fill="none" stroke="currentColor"
                                stroke-width="1" />
                        </svg>
                    </button>
                    <LayoutPicker v-if="flyoutOpen" class="win-maximize__flyout" @pointerdown.stop
                        @select="selectLayout" />
                </div>

                <button class="win-btn win-btn--close" title="Закрыть" @click.stop="process.close()">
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
    position: absolute;
    display: flex;
    outline: none;
    border-radius: 8px;
    transition: left 0.18s ease-out, top 0.18s ease-out, width 0.18s ease-out, height 0.18s ease-out;
    flex-direction: column;
    background-color: #1f1f1f;
    border: 1px solid #383838;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
    color: #ffffff;

    &.is-active {
        border-color: #525252;
        box-shadow: 0 18px 48px rgba(0, 0, 0, 0.75);
    }

    &.is-interacting {
        transition: none;
    }

    &.is-snapped {
        border-radius: 0;
    }

    &.is-maximized {
        border: none;
    }

    &__header {
        height: 32px;
        min-height: 32px;
        background-color: #2b2b2b;
        
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-left: 12px;
        user-select: none;
        cursor: default;
        touch-action: none;
        border-radius: 7px 7px 0 0;
    }

    &.is-snapped &__header {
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

    &.is-snapped &__body {
        border-radius: 0;
    }

    /* 8 невидимых ручек ресайза по краям и углам */
    &__resizer {
        position: absolute;
        z-index: 5;
        user-select: none;
        touch-action: none;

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

.is-snapped .win-btn--close {
    border-top-right-radius: 0;
}

.win-maximize {
    position: relative;
    display: flex;

    &__flyout {
        position: absolute;
        top: 100%;
        right: -46px;
        z-index: 10;
    }
}

@media (prefers-reduced-motion: reduce) {
    .os-window {
        transition: none;
    }
}
</style>
