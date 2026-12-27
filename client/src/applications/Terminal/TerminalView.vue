<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'
import type { Terminal } from '@xterm/xterm'
import { terminal, type TerminalSession } from '@/api/api'
import XtermTerminal from './XtermTerminal.vue'
import TerminalContextMenu from './TerminalContextMenu.vue'
import TerminalSearch from './TerminalSearch.vue'

const emit = defineEmits<{
    (e: 'new-tab'): void
    (e: 'close-tab'): void
}>()

const xtermRef = ref<InstanceType<typeof XtermTerminal> | null>(null)
const menuRef = ref<InstanceType<typeof TerminalContextMenu> | null>(null)
const termRef = ref<Terminal | null>(null)
const searchVisible = ref(false)

let session: TerminalSession | null = null
let disposed = false

/**
 * Вызывается, когда xterm готов к работе.
 * 1. Создаём сессию через TerminalClient.
 * 2. Привязываем xterm к сессии (bind), чтобы receive/restore писали в xterm.
 * 3. Пробрасываем пользовательский ввод и ресайз в PTY.
 */
async function onReady(term: Terminal) {
    termRef.value = term

    // Ввод пользователя → PTY
    term.onData((data) => {
        session?.send(data)
    })

    // Изменение размера → PTY
    term.onResize(({ cols, rows }) => {
        session?.resize(cols, rows)
    })

    try {
        session = await terminal.create({ cols: term.cols, rows: term.rows })
    } catch (e) {
        console.error(e)
        term.write(
            `\r\n\x1b[31mНе удалось создать сессию терминала: ${String(e)}\x1b[0m\r\n`
        )
        return
    }

    if (disposed) return

    // Привязываем xterm к сессии — с этого момента receive/restore пишут сюда.
    // Если у TerminalSession другой способ привязки, адаптируйте эту строку.
    if (typeof session.bind === 'function') {
        session.bind(term)
    } else {
        console.warn(
            '[TerminalView] TerminalSession.bind() не найден. ' +
            'Добавьте метод bind(term) в TerminalSession (см. README).'
        )
    }

    // Синхронизируем актуальный размер PTY с сервером
    session.resize(term.cols, term.rows)

    term.focus()
}

function onContextMenu(e: MouseEvent) {
    e.preventDefault()
    menuRef.value?.show(e)
}

function openSearch() {
    searchVisible.value = true
}

function closeSearch() {
    searchVisible.value = false
    // Возвращаем фокус терминалу
    nextTick(() => xtermRef.value?.focus())
}

function searchNext(query: string): boolean {
    return xtermRef.value?.searchNext(query) ?? false
}

function searchPrevious(query: string): boolean {
    return xtermRef.value?.searchPrevious(query) ?? false
}

function clearSearch() {
    xtermRef.value?.clearSearch()
}

onBeforeUnmount(() => {
    disposed = true
    session?.exit?.(0)
    // Session управляется TerminalClient, поэтому здесь только сбрасываем ссылку.
    // Если нужно явно закрыть сессию — вызовите session?.close?.()
    session = null

})
</script>

<template>
    <div class="terminal-view" @contextmenu="onContextMenu">
        <XtermTerminal ref="xtermRef" @ready="onReady" @search="openSearch" @new-tab="emit('new-tab')"
            @close-tab="emit('close-tab')" />

        <TerminalContextMenu ref="menuRef" :term="termRef" @search="openSearch" />

        <TerminalSearch v-if="searchVisible" :find-next="searchNext" :find-previous="searchPrevious"
            :clear="clearSearch" @close="closeSearch" />
    </div>
</template>

<style scoped>
.terminal-view {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #300a24;
    /* совпадает с темой, чтобы не мигало при инициализации */
}
</style>