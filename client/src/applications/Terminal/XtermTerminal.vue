<script setup lang="ts">
import {
    onBeforeUnmount,
    onMounted,
    ref,
    shallowRef,
    watch,
} from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { SearchAddon } from '@xterm/addon-search'
import '@xterm/xterm/css/xterm.css'
import { ubuntuTheme, searchDecorations } from './ubuntuTheme'

// в начале <script setup>
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/700.css'

import '@fontsource/jetbrains-mono/cyrillic-400.css'

const props = withDefaults(
    defineProps<{
        fontSize?: number
        fontFamily?: string
        scrollback?: number
        allowTransparency?: boolean
    }>(),
    {
        fontSize: 14,
        fontFamily:
            '"JetBrains Mono", "UbuntuMono Nerd Font", "Ubuntu Mono", "Cascadia Mono", "JetBrains Mono", "DejaVu Sans Mono", Consolas, monospace',
        scrollback: 10000,
        allowTransparency: true,
    }
)

const emit = defineEmits<{
    (e: 'ready', term: Terminal): void
    (e: 'data', data: string): void
    (e: 'resize', size: { cols: number; rows: number }): void
    (e: 'search'): void
    (e: 'new-tab'): void
    (e: 'close-tab'): void
}>()

const container = ref<HTMLDivElement | null>(null)
const term = shallowRef<Terminal | null>(null)
const fitAddon = new FitAddon()
const searchAddon = new SearchAddon()
let resizeObserver: ResizeObserver | null = null

/** Копирование выделенного текста */
async function copySelection(t: Terminal) {
    const sel = t.getSelection()
    if (!sel) return
    try {
        await navigator.clipboard.writeText(sel)
    } catch {
        /* игнорируем — например, нет разрешения */
    }
}

/** Вставка из буфера через встроенный paste (сохраняет bracketed paste) */
async function pasteFromClipboard(t: Terminal) {
    try {
        const text = await navigator.clipboard.readText()
        if (text) t.paste(text)
    } catch {
        /* игнорируем */
    }
}

/**
 * Горячие клавиши в стиле Ubuntu-терминала.
 * Возврат false — xterm не обрабатывает клавишу сам.
 * Важно: обрабатываем только keydown, keyup пропускаем.
 */
function setupKeybindings(t: Terminal) {
    t.attachCustomKeyEventHandler((e: KeyboardEvent) => {
        if (e.type !== 'keydown') return true

        const ctrl = e.ctrlKey
        const shift = e.shiftKey
        const meta = e.metaKey
        const code = e.code

        // Ctrl+Shift+C / Cmd+C — копировать
        if ((ctrl && shift && code === 'KeyC') || (meta && code === 'KeyC')) {
            void copySelection(t)
            return false
        }

        // Ctrl+Shift+V / Ctrl+V / Cmd+V — вставить
        if (
            (ctrl && shift && code === 'KeyV') ||
            (ctrl && !shift && !meta && code === 'KeyV') ||
            (meta && code === 'KeyV')
        ) {
            void pasteFromClipboard(t)
            return false
        }

        // Ctrl+Shift+A — выделить всё
        if (ctrl && shift && code === 'KeyA') {
            t.selectAll()
            return false
        }

        // Ctrl+Shift+F — поиск
        if (ctrl && shift && code === 'KeyF') {
            emit('search')
            return false
        }

        // Ctrl+Shift+T / Ctrl+Shift+W — вкладки (обрабатывает родитель)
        if (ctrl && shift && code === 'KeyT') {
            emit('new-tab')
            return false
        }
        if (ctrl && shift && code === 'KeyW') {
            emit('close-tab')
            return false
        }

        // Shift+PageUp / Shift+PageDown — прокрутка по страницам
        if (shift && code === 'PageUp') {
            t.scrollPages(-1)
            return false
        }
        if (shift && code === 'PageDown') {
            t.scrollPages(1)
            return false
        }

        // Ctrl+Insert / Shift+Insert — X11-стиль копирования/вставки
        if (ctrl && code === 'Insert') {
            void copySelection(t)
            return false
        }
        if (shift && code === 'Insert') {
            void pasteFromClipboard(t)
            return false
        }

        // Всё остальное — отдаём xterm
        return true
    })
}

onMounted(async () => {
    if (!container.value) return

    // Дождаться загрузки шрифтов до измерения ячейки
    try {
        await document.fonts.load(`${props.fontSize}px "Ubuntu Mono"`)
        await document.fonts.ready
    } catch { /* ignore */ }

    const terminal = new Terminal({
        theme: ubuntuTheme,
        fontFamily: props.fontFamily,
        fontSize: props.fontSize,
        lineHeight: 1.0,
        letterSpacing: 0,
        allowTransparency: props.allowTransparency,
        cursorBlink: true,
        cursorStyle: 'block',
        scrollback: props.scrollback,
        tabStopWidth: 8,
        convertEol: false,
        disableStdin: false,
        drawBoldTextInBrightColors: true,
        minimumContrastRatio: 1,
        rescaleOverlappingGlyphs: false,
        smoothScrollDuration: 0,
    })

    terminal.loadAddon(fitAddon)
    terminal.loadAddon(new WebLinksAddon())
    terminal.loadAddon(searchAddon)

    terminal.open(container.value)
    setupKeybindings(terminal)

    // Первичный fit после вставки в DOM
    requestAnimationFrame(() => {
        try {
            fitAddon.fit()
            emit('resize', { cols: terminal.cols, rows: terminal.rows })
        } catch {
            /* контейнер ещё не имеет размеров */
        }
        terminal.focus()
    })

    // Реакция на изменение размеров контейнера
    resizeObserver = new ResizeObserver(() => {
        try {
            fitAddon.fit()
        } catch {
            /* игнорируем */
        }
    })
    resizeObserver.observe(container.value)

    // Проброс событий наружу
    terminal.onData((data) => emit('data', data))
    terminal.onResize(({ cols, rows }) => emit('resize', { cols, rows }))

    term.value = terminal
    emit('ready', terminal)
})

onBeforeUnmount(() => {
    resizeObserver?.disconnect()
    resizeObserver = null
    term.value?.dispose()
    term.value = null
})

// Реакция на изменение пропсов
watch(
    () => props.fontSize,
    (size) => {
        if (term.value && size) {
            term.value.options.fontSize = size
            fitAddon.fit()
        }
    }
)

watch(
    () => props.fontFamily,
    async (family) => {
        if (!term.value || !family) return
        await document.fonts.ready
        term.value.options.fontFamily = family
        fitAddon.fit()
    }
)

/** Программный поиск — используется из TerminalView */
function searchNext(query: string) {
    if (!query) {
        searchAddon.clearDecorations()
        return false
    }
    return searchAddon.findNext(query, {
        caseSensitive: false,
        regex: false,
        wholeWord: false,
        incremental: true,
        decorations: searchDecorations,
    })
}

function searchPrevious(query: string) {
    if (!query) return false
    return searchAddon.findPrevious(query, {
        caseSensitive: false,
        regex: false,
        wholeWord: false,
        incremental: true,
        decorations: searchDecorations,
    })
}

function clearSearch() {
    searchAddon.clearDecorations()
}

defineExpose({
    term,
    fit: () => fitAddon.fit(),
    focus: () => term.value?.focus(),
    searchNext,
    searchPrevious,
    clearSearch,
})
</script>

<template>
    <div ref="container" class="xterm-host" />
</template>

<style scoped>
.xterm-host {
    width: 100%;
    height: 100%;
    background: transparent;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
}

/* Тонкий скроллбар в стиле Ubuntu */
.xterm-host :deep(.xterm-viewport::-webkit-scrollbar) {
    width: 6px;
}

.xterm-host :deep(.xterm-viewport::-webkit-scrollbar-thumb) {
    background: rgba(255, 255, 255, 0.2);
    border-radius: 3px;
}

.xterm-host :deep(.xterm-viewport::-webkit-scrollbar-thumb:hover) {
    background: rgba(255, 255, 255, 0.35);
}

.xterm-host :deep(.xterm-viewport::-webkit-scrollbar-track) {
    background: transparent;
}
</style>