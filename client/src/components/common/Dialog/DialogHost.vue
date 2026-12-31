<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { resolveDialog, useDialogQueue } from '@/system/dialog'

const queue = useDialogQueue()
const current = computed(() => queue[0])

const dialogRef = ref<HTMLElement | null>(null)
let prevFocus: HTMLElement | null = null

watch(
    () => current.value?.id,
    async (id) => {
        if (id !== undefined) {
            prevFocus = document.activeElement as HTMLElement | null
            await nextTick()
            dialogRef.value?.focus()
        } else {
            prevFocus?.focus?.()
            prevFocus = null
        }
    },
    { immediate: true },
)

function onConfirm() {
    if (current.value) resolveDialog(current.value.id, true)
}
function onCancel() {
    if (current.value) resolveDialog(current.value.id, false)
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onCancel()
    }
    if (e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        onConfirm()
    }
}

onBeforeUnmount(() => {
    // если хоста размонтировали с открытым диалогом — считаем это отменой
    if (current.value) resolveDialog(current.value.id, false)
})
</script>

<template>
    <Teleport to="body">
        <div v-if="current" class="dlg-overlay" @mousedown.stop>
            <div :key="current.id" ref="dialogRef" class="dlg" role="dialog" aria-modal="true" tabindex="-1"
                @keydown="onKeydown">
                <div v-if="current.options.title" class="dlg__title">
                    {{ current.options.title }}
                </div>
                <div class="dlg__message">{{ current.options.message }}</div>
                <div class="dlg__actions">
                    <button class="dlg__btn" type="button" @click="onCancel">
                        {{ current.options.cancelLabel ?? 'Отмена' }}
                    </button>
                    <button class="dlg__btn" :class="current.options.danger ? 'dlg__btn--danger' : 'dlg__btn--primary'"
                        type="button" @click="onConfirm">
                        {{ current.options.confirmLabel ?? 'OK' }}
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<style scoped lang="scss">
.dlg-overlay {
    position: fixed;
    inset: 0;
    z-index: 999999;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.55);
    animation: dlg-fade 0.12s ease-out;
}

.dlg {
    min-width: 320px;
    max-width: 480px;
    padding: 20px;
    background: #2a2a2a;
    border: 1px solid #444;
    border-radius: 8px;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.7);
    color: #e3e3e3;
    font: 13px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif;
    outline: none;
}

.dlg__title {
    margin-bottom: 10px;
    font-size: 15px;
    font-weight: 600;
    color: #fff;
}

.dlg__message {
    margin-bottom: 18px;
    color: #c8c8c8;
    white-space: pre-wrap;
}

.dlg__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}

.dlg__btn {
    padding: 6px 16px;
    border: 1px solid #4a4a4a;
    border-radius: 4px;
    background: transparent;
    color: #e3e3e3;
    font: inherit;
    cursor: pointer;
    transition: background 0.1s, border-color 0.1s;

    &:hover {
        background: #3a3a3a;
    }

    &:focus-visible {
        outline: 2px solid #4a9eff;
        outline-offset: 1px;
    }

    &--primary {
        background: #2d6cb5;
        border-color: #3d7cc5;

        &:hover {
            background: #3d7cc5;
        }
    }

    &--danger {
        background: #b52d2d;
        border-color: #c53d3d;

        &:hover {
            background: #c53d3d;
        }
    }
}

@keyframes dlg-fade {
    from {
        opacity: 0;
    }

    to {
        opacity: 1;
    }
}

@media (prefers-reduced-motion: reduce) {
    .dlg-overlay {
        animation: none;
    }
}
</style>