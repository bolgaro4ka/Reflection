<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue'
import { useProcess } from '@/system/context'
import { ApiError, files, type Scope } from '@/api/api'
import { pickFile } from '@/system/picker'

const props = defineProps<{
    path?: string
    scope?: Scope
}>()

const process = useProcess()

const currentPath = ref<string | null>(props.path ?? null)
const currentScope = ref<Scope>(props.scope ?? 'home')

const text = ref('')
const savedText = ref('')
const mtime = ref<number | undefined>(undefined)
const loading = ref(false)
const saving = ref(false)
const error = ref<string | null>(null)
const status = ref('')

const filename = computed(() => currentPath.value?.split('/').pop() ?? 'Блокнот')
const modified = computed(() => text.value !== savedText.value)

watchEffect(() => {
    process.setTitle(`${modified.value ? '● ' : ''}${filename.value}`)
})

/* ───────── Меню ───────── */
const fileMenuOpen = ref(false)
const fileMenuRef = ref<HTMLElement | null>(null)

function toggleFileMenu() {
    fileMenuOpen.value = !fileMenuOpen.value
    if (fileMenuOpen.value) document.addEventListener('mousedown', onDocClick)
    else document.removeEventListener('mousedown', onDocClick)
}

function closeFileMenu() {
    fileMenuOpen.value = false
    document.removeEventListener('mousedown', onDocClick)
}

function onDocClick(e: MouseEvent) {
    if (fileMenuRef.value && !fileMenuRef.value.contains(e.target as Node)) closeFileMenu()
}

onBeforeUnmount(() => {
    document.removeEventListener('mousedown', onDocClick)
    clearTimeout(statusTimer)
})

/* ───────── Загрузка ───────── */
onMounted(async () => {
    if (props.path) await loadFile(props.path, props.scope ?? 'home')
})

async function loadFile(path: string, scope: Scope) {
    loading.value = true
    error.value = null
    try {
        const file = await files.read(path, scope)
        text.value = file.content
        savedText.value = file.content
        mtime.value = file.mtime
        currentPath.value = path
        currentScope.value = scope
    } catch (e) {
        if (e instanceof ApiError && e.code === 'ENOENT') {
            // Новый файл
            text.value = ''
            savedText.value = ''
            mtime.value = undefined
            currentPath.value = path
            currentScope.value = scope
        } else {
            error.value = e instanceof Error ? e.message : 'Не удалось открыть файл'
        }
    } finally {
        loading.value = false
    }
}

/* ───────── Команды меню ───────── */
function menuNew() {
    closeFileMenu()
    if (modified.value && !confirm('Есть несохранённые изменения. Создать новый файл?')) return
    text.value = ''
    savedText.value = ''
    mtime.value = undefined
    currentPath.value = null
    error.value = null
}

async function menuOpen() {
    closeFileMenu()
    if (modified.value && !confirm('Есть несохранённые изменения. Открыть другой файл?')) return

    const result = await pickFile({
        mode: 'open',
        scope: currentScope.value,
        initialPath: currentPath.value
            ? currentPath.value.split('/').slice(0, -1).join('/') || '/'
            : '/',
    })
    if (result) await loadFile(result.path, result.scope)
}

function menuSave() {
    closeFileMenu()
    void save()
}

function menuSaveAs() {
    closeFileMenu()
    void saveAs()
}

async function save() {
    if (currentPath.value) await saveTo(currentPath.value, currentScope.value)
    else await saveAs()
}

async function saveAs() {
    const result = await pickFile({
        mode: 'save',
        scope: currentScope.value,
        initialPath: currentPath.value
            ? currentPath.value.split('/').slice(0, -1).join('/') || '/'
            : '/',
        suggestedName: currentPath.value ? filename.value : 'Новый файл.txt',
    })
    if (result) await saveTo(result.path, result.scope)
}

async function saveTo(path: string, scope: Scope) {
    saving.value = true
    error.value = null
    try {
        const sameTarget = path === currentPath.value && scope === currentScope.value
        const expected = sameTarget ? mtime.value : undefined
        const result = await files.write(path, text.value, expected, scope)
        mtime.value = result.mtime
        savedText.value = text.value
        currentPath.value = path
        currentScope.value = scope
        flashStatus('Сохранено')
    } catch (e) {
        if (e instanceof ApiError && e.code === 'ECONFLICT') {
            if (confirm('Файл был изменён извне. Перезаписать?')) {
                try {
                    const result = await files.write(path, text.value, undefined, scope)
                    mtime.value = result.mtime
                    savedText.value = text.value
                    currentPath.value = path
                    currentScope.value = scope
                    flashStatus('Сохранено')
                } catch (e2) {
                    error.value = e2 instanceof Error ? e2.message : 'Ошибка сохранения'
                }
            }
        } else {
            error.value = e instanceof Error ? e.message : 'Ошибка сохранения'
        }
    } finally {
        saving.value = false
    }
}

/* ───────── Статус ───────── */
let statusTimer: number | undefined
function flashStatus(msg: string) {
    status.value = msg
    clearTimeout(statusTimer)
    statusTimer = window.setTimeout(() => { status.value = '' }, 2500)
}

/* ───────── Клавиатура ───────── */
function onKeydown(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey
    if (!mod) return

    const key = e.key.toLowerCase()
    if (key === 's' && e.shiftKey) {
        e.preventDefault()
        void saveAs()
        return
    }
    if (key === 's') {
        e.preventDefault()
        void save()
        return
    }
    if (key === 'o') {
        e.preventDefault()
        void menuOpen()
        return
    }
    if (key === 'n') {
        e.preventDefault()
        menuNew()
        return
    }
}
</script>

<template>
    <WindowFrame>
        <div class="np" @keydown="onKeydown">
            <!-- Меню -->
            <div class="np__menubar">
                <div ref="fileMenuRef" class="np__menu-container">
                    <button
                        class="np__menu-btn"
                        :class="{ 'is-open': fileMenuOpen }"
                        @click="toggleFileMenu"
                    >Файл</button>
                    <div v-if="fileMenuOpen" class="np__menu" @click.stop>
                        <button class="np__menu-item" @click="menuNew">
                            <span>Создать</span>
                            <span class="np__menu-shortcut">Ctrl+N</span>
                        </button>
                        <button class="np__menu-item" @click="menuOpen">
                            <span>Открыть…</span>
                            <span class="np__menu-shortcut">Ctrl+O</span>
                        </button>
                        <div class="np__menu-divider" />
                        <button class="np__menu-item" @click="menuSave">
                            <span>Сохранить</span>
                            <span class="np__menu-shortcut">Ctrl+S</span>
                        </button>
                        <button class="np__menu-item" @click="menuSaveAs">
                            <span>Сохранить как…</span>
                            <span class="np__menu-shortcut">Ctrl+Shift+S</span>
                        </button>
                    </div>
                </div>
            </div>

            <!-- Контент -->
            <div v-if="loading" class="np__state">Загрузка…</div>
            <div v-else-if="error" class="np__state np__state--error">{{ error }}</div>
            <textarea
                v-else
                v-model="text"
                class="np__text"
                placeholder="Начните печатать"
                spellcheck="false"
            />

            <!-- Статус-бар -->
            <div class="np__status">
                <span v-if="status" class="np__status-saved">{{ status }}</span>
                <span v-else-if="saving" class="np__status-saving">Сохранение…</span>
                <span v-else-if="modified" class="np__status-modified">Изменено</span>
                <span v-else class="np__status-path">{{ currentPath ?? 'Безымянный' }}</span>
            </div>
        </div>
    </WindowFrame>
</template>

<style scoped lang="scss">
.np {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: #1e1e1e;
    color: #e3e3e3;
}

.np__menubar {
    display: flex;
    align-items: center;
    height: 28px;
    padding: 0 4px;
    background: #252525;
    border-bottom: 1px solid #3a3a3a;
    flex-shrink: 0;
    font-size: 13px;
}
.np__menu-container { position: relative; }
.np__menu-btn {
    padding: 4px 10px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: #e3e3e3;
    font: inherit;
    cursor: pointer;

    &:hover, &.is-open { background: #3d3d3d; }
}
.np__menu {
    position: absolute;
    top: 100%;
    left: 0;
    min-width: 220px;
    margin-top: 2px;
    padding: 4px;
    background: #2a2a2a;
    border: 1px solid #444;
    border-radius: 6px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
    z-index: 100;
}
.np__menu-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    width: 100%;
    padding: 6px 10px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    text-align: left;
    font: inherit;

    &:hover { background: #3d5a80; }
}
.np__menu-shortcut { color: #888; font-size: 11px; }
.np__menu-divider { height: 1px; margin: 4px 0; background: #3d3d3d; }

.np__state {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #8a8a8a;
    font-size: 14px;
    &--error { color: #ff8a80; }
}
.np__text {
    flex: 1;
    display: block;
    width: 100%;
    padding: 12px 14px;
    border: none;
    outline: none;
    resize: none;
    background: transparent;
    color: #e3e3e3;
    font: 14px/1.5 Consolas, 'Cascadia Code', monospace;
    tab-size: 4;
}
.np__status {
    display: flex;
    align-items: center;
    height: 24px;
    padding: 0 12px;
    background: #252525;
    border-top: 1px solid #3a3a3a;
    font-size: 12px;
    color: #8a8a8a;
    flex-shrink: 0;
}
.np__status-saved { color: #6dd58c; }
.np__status-saving { color: #ffd166; }
.np__status-modified { color: #ff9f43; }
.np__status-path { opacity: 0.6; }
</style>