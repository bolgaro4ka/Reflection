<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import type { Terminal } from '@xterm/xterm'

const props = defineProps<{
    term: Terminal | null
}>()

const emit = defineEmits<{
    (e: 'search'): void
}>()

const visible = ref(false)
const position = reactive({ x: 0, y: 0 })
const menuRef = ref<HTMLDivElement | null>(null)

/** Открыть меню в точке курсора (с учётом границ окна) */
function show(e: MouseEvent) {
    e.preventDefault()
    const menuWidth = 180
    const menuHeight = 200
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8)
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8)
    position.x = Math.max(8, x)
    position.y = Math.max(8, y)
    visible.value = true
}

function hide() {
    visible.value = false
}

async function copy() {
    const t = props.term
    if (!t) return
    const sel = t.getSelection()
    if (sel) {
        try {
            await navigator.clipboard.writeText(sel)
        } catch {
            /* ignore */
        }
    }
    hide()
}

async function paste() {
    const t = props.term
    if (!t) return
    try {
        const text = await navigator.clipboard.readText()
        if (text) t.paste(text)
    } catch {
        /* ignore */
    }
    hide()
}

function selectAll() {
    props.term?.selectAll()
    hide()
}

function clear() {
    props.term?.clear()
    hide()
}

function search() {
    emit('search')
    hide()
}

function onDocumentClick(e: MouseEvent) {
    if (!visible.value) return
    if (menuRef.value && !menuRef.value.contains(e.target as Node)) {
        hide()
    }
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') hide()
}

onMounted(() => {
    document.addEventListener('click', onDocumentClick, true)
    document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
    document.removeEventListener('click', onDocumentClick, true)
    document.removeEventListener('keydown', onKeydown)
})

defineExpose({ show, hide })
</script>

<template>
    <Teleport to="body">
        <div v-if="visible" ref="menuRef" class="context-menu"
            :style="{ left: position.x + 'px', top: position.y + 'px' }" @contextmenu.prevent @click.stop>
            <button :disabled="!term?.hasSelection()" @click="copy">
                <span>Копировать</span>
                <span class="shortcut">Ctrl+Shift+C</span>
            </button>
            <button @click="paste">
                <span>Вставить</span>
                <span class="shortcut">Ctrl+Shift+V</span>
            </button>
            <button @click="selectAll">
                <span>Выделить всё</span>
                <span class="shortcut">Ctrl+Shift+A</span>
            </button>
            <hr />
            <button @click="clear">
                <span>Очистить</span>
            </button>
            <button @click="search">
                <span>Найти…</span>
                <span class="shortcut">Ctrl+Shift+F</span>
            </button>
        </div>
    </Teleport>
</template>

<style scoped>
.context-menu {
    position: fixed;
    z-index: 1000;
    min-width: 180px;
    padding: 4px 0;
    background: #3c3c3c;
    border: 1px solid #555;
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
    font-size: 13px;
    color: #eee;
    user-select: none;
}

.context-menu button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    padding: 6px 14px;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.context-menu button:hover:not(:disabled) {
    background: #504e4e;
}

.context-menu button:disabled {
    opacity: 0.4;
    cursor: default;
}

.context-menu .shortcut {
    color: #999;
    font-size: 11px;
    margin-left: 12px;
}

.context-menu hr {
    margin: 4px 0;
    border: none;
    border-top: 1px solid #555;
}
</style>