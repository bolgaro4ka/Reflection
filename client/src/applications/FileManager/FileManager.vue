<script setup lang="ts">
import {
    computed, nextTick, onBeforeUnmount, onMounted, reactive, ref,
} from 'vue'
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue'
import { useProcess } from '@/system/context'
import {
    ApiError, auth, files, joinPath, trash,
    type FileInfo, type Scope, type TrashItem,
} from '@/api/api'
import ContextMenu from './ContextMenu.vue'
import FileIcon from './FileIcon.vue'
import { classify, formatDate, formatSize, type MenuItem } from './utils'
import { openFile } from '@/system/launcher'
import { completePick, type PickOptions } from '@/system/picker'

import { confirmDialog } from '@/system/dialog'

/* ───────── Пропсы ───────── */
const props = withDefaults(defineProps<{
    initialPath?: string
    initialScope?: Scope
    pick?: PickOptions
}>(), {
    initialPath: '/',
    initialScope: 'home',
})

const process = useProcess()

/* ───────── Состояние ───────── */
const path = ref(props.initialPath)
const scope = ref<Scope>(props.initialScope)
const entries = ref<FileInfo[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const status = ref('')

// Вид
const viewMode = ref<'list' | 'grid'>('list')
const sortKey = ref<'name' | 'size' | 'mtime' | 'type'>('name')
const sortDir = ref<'asc' | 'desc'>('asc')
const searchQuery = ref('')
const showHidden = ref(false)
const editPathMode = ref(false)
const pathInput = ref('')

// Выделение
const selection = ref<Set<string>>(new Set())
const lastIndex = ref(-1)

// История
const history = ref<Array<{ path: string; scope: Scope }>>([
    { path: props.initialPath, scope: props.initialScope },
])
const historyIndex = ref(0)

// Корзина
const isTrash = ref(false)
const trashItems = ref<TrashItem[]>([])

// Контекстное меню
const contextMenu = ref<{ x: number; y: number; items: MenuItem[] } | null>(null)

// Inline-переименование / создание
const renaming = ref<string | null>(null)
const renameValue = ref('')
const creating = ref<'folder' | 'file' | null>(null)
const createValue = ref('')
const createInput = ref<HTMLInputElement | null>(null)
const renameInput = ref<HTMLInputElement | null>(null)

// DnD
const dragOver = ref<string | null>(null)
const isExternalDragOver = ref(false)
let dragCounter = 0

// Загрузки
const uploads = ref<Array<{ name: string; progress: number }>>([])

// Буфер обмена
const clipboard = ref<{ paths: string[]; scope: Scope; cut: boolean } | null>(null)

// Пользователь
const isAdmin = ref(false)
const trashCount = ref(0)

// Пикер
const isPicker = computed(() => !!props.pick)
const pickMode = computed(() => props.pick?.mode ?? 'open')
const pickFileName = ref(props.pick?.suggestedName ?? '')

const pickSelectedName = computed(() => {
    if (pickMode.value !== 'open') return null
    const names = [...selection.value]
    if (names.length !== 1) return null
    const entry = entries.value.find(e => e.name === names[0])
    if (!entry || entry.type === 'directory') return null
    return names[0]
})

const pickTargetPath = computed(() => {
    if (!isPicker.value) return null
    if (pickMode.value === 'directory') return path.value
    if (pickMode.value === 'save') {
        const name = pickFileName.value.trim()
        return name ? joinPath(path.value, name) : null
    }
    return pickSelectedName.value ? joinPath(path.value, pickSelectedName.value) : null
})

const canConfirmPick = computed(() => {
    if (!isPicker.value) return false
    if (pickMode.value === 'directory') return true
    if (pickMode.value === 'save') return pickFileName.value.trim().length > 0
    return pickSelectedName.value !== null
})

const pickTitle = computed(() => {
    if (!props.pick) return ''
    if (props.pick.title) return props.pick.title
    return { open: 'Открыть файл', save: 'Сохранить как', directory: 'Выбрать папку' }[pickMode.value]
})

const confirmPickLabel = computed(() =>
    ({ open: 'Открыть', save: 'Сохранить', directory: 'Выбрать' }[pickMode.value]),
)

async function confirmPick() {
    if (!canConfirmPick.value) return
    const target = pickTargetPath.value
    if (!target) return

    // В режиме save — предупреждаем о перезаписи существующего файла
    if (pickMode.value === 'save') {
        try {
            await files.stat(target, scope.value)
            if (!confirm(`Файл «${pickFileName.value}» уже существует. Перезаписать?`)) return
        } catch { /* файла нет — ок */ }
    }

    completePick(process.pid, { path: target, scope: scope.value })
    process.close()
}

function cancelPick() {
    completePick(process.pid, null)
    process.close()
}

// Скрытый input для выбора файлов
const fileInput = ref<HTMLInputElement | null>(null)

/* ───────── Производные ───────── */
const canGoBack = computed(() => historyIndex.value > 0)
const canGoForward = computed(() => historyIndex.value < history.value.length - 1)
const canGoUp = computed(() => !isTrash.value && path.value !== '/')

const breadcrumbs = computed(() => {
    const parts = path.value.split('/').filter(Boolean)
    const list: Array<{ label: string; path: string }> = [{ label: 'Корень', path: '/' }]
    let acc = ''
    for (const part of parts) {
        acc += '/' + part
        list.push({ label: part, path: acc })
    }
    return list
})

const visibleEntries = computed(() => {
    let list = entries.value
    if (!showHidden.value) list = list.filter(e => !e.name.startsWith('.'))
    if (searchQuery.value) {
        const q = searchQuery.value.toLowerCase()
        list = list.filter(e => e.name.toLowerCase().includes(q))
    }
    const dir = sortDir.value === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
        const aDir = a.type === 'directory' ? 0 : 1
        const bDir = b.type === 'directory' ? 0 : 1
        if (aDir !== bDir) return aDir - bDir
        let cmp = 0
        switch (sortKey.value) {
            case 'name':
                cmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
                break
            case 'size':
                cmp = a.size - b.size
                break
            case 'mtime':
                cmp = a.mtime - b.mtime
                break
            case 'type': {
                const ka = classify(a.name, a.type === 'directory')
                const kb = classify(b.name, b.type === 'directory')
                cmp = ka.localeCompare(kb)
                break
            }
        }
        return cmp * dir
    })
})

const selectedCount = computed(() => selection.value.size)
const selectedSize = computed(() =>
    visibleEntries.value
        .filter(e => selection.value.has(e.name))
        .reduce((s, e) => s + e.size, 0),
)
const selectedEntries = computed(() =>
    visibleEntries.value.filter(e => selection.value.has(e.name)),
)

/* ───────── Навигация ───────── */
async function navigate(newPath: string, newScope?: Scope, pushHistory = true) {
    if (isTrash.value) isTrash.value = false
    path.value = newPath
    if (newScope) scope.value = newScope
    if (pushHistory) {
        history.value = history.value.slice(0, historyIndex.value + 1)
        history.value.push({ path: newPath, scope: scope.value })
        historyIndex.value = history.value.length - 1
    }
    selection.value = new Set()
    lastIndex.value = -1
    searchQuery.value = ''
    renaming.value = null
    creating.value = null
    await loadEntries()
}

async function goBack() {
    if (!canGoBack.value) return
    historyIndex.value--
    const h = history.value[historyIndex.value]
    await navigate((h as { path: string, scope: Scope }).path, (h as { path: string, scope: Scope }).scope, false)
}

async function goForward() {
    if (!canGoForward.value) return
    historyIndex.value++
    const h = history.value[historyIndex.value]
    await navigate((h as { path: string, scope: Scope }).path, (h as { path: string, scope: Scope }).scope, false)
}

async function goUp() {
    if (!canGoUp.value) return
    const parts = path.value.split('/').filter(Boolean)
    parts.pop()
    await navigate('/' + parts.join('/'))
}

async function refresh() {
    if (isTrash.value) await loadTrash()
    else await loadEntries()
}

async function loadEntries() {
    loading.value = true
    error.value = null
    try {
        entries.value = await files.list(path.value, scope.value)
    } catch (e) {
        entries.value = []
        error.value = e instanceof ApiError ? e.message : 'Не удалось загрузить содержимое'
    } finally {
        loading.value = false
    }
}

async function loadTrash() {
    loading.value = true
    error.value = null
    try {
        trashItems.value = await trash.list()
        trashCount.value = trashItems.value.length
    } catch (e) {
        trashItems.value = []
        error.value = e instanceof Error ? e.message : 'Не удалось загрузить корзину'
    } finally {
        loading.value = false
    }
}

async function openTrash() {
    isTrash.value = true
    selection.value = new Set()
    searchQuery.value = ''
    await loadTrash()
}

/* ───────── Выделение ───────── */
function selectEntry(entry: FileInfo, e: MouseEvent) {
    e.stopPropagation()

    if (isPicker.value) {
        // В пикере всегда одиночный выбор
        selection.value = new Set([entry.name])
        lastIndex.value = visibleEntries.value.findIndex(x => x.name === entry.name)
        return
    }
    const idx = visibleEntries.value.findIndex(x => x.name === entry.name)

    if (e.shiftKey && lastIndex.value >= 0) {
        const [start, end] = [lastIndex.value, idx].sort((a, b) => a - b)
        const s = new Set(selection.value)
        for (let i = start; (i as number) <= (end as number); (i as number)++) s.add((visibleEntries.value[(i as number)] as any).name)
        selection.value = s
    } else if (e.ctrlKey || e.metaKey) {
        const s = new Set(selection.value)
        if (s.has(entry.name)) s.delete(entry.name)
        else s.add(entry.name)
        selection.value = s
        lastIndex.value = idx
    } else {
        selection.value = new Set([entry.name])
        lastIndex.value = idx
    }
}

function onBackgroundClick(e: MouseEvent) {
    const target = e.target as HTMLElement
    if (target.closest('[data-entry]')) return
    selection.value = new Set()
    lastIndex.value = -1
}

function selectAll() {
    selection.value = new Set(visibleEntries.value.map(x => x.name))
}

/* ───────── Открытие ───────── */
async function openEntry(entry: FileInfo) {
    if (isPicker.value) {
        if (entry.type === 'directory') {
            await navigate(joinPath(path.value, entry.name))
            return
        }
        if (pickMode.value === 'open') {
            completePick(process.pid, { path: joinPath(path.value, entry.name), scope: scope.value })
            process.close()
            return
        }
        if (pickMode.value === 'save') {
            pickFileName.value = entry.name
            return
        }
        return // directory — файлы игнорируем
    }

    // обычное поведение
    if (entry.type === 'directory') {
        await navigate(joinPath(path.value, entry.name))
    } else {
        await openFile(joinPath(path.value, entry.name), scope.value, entry.name)
    }
}

/* ───────── Создание ───────── */
function startCreate(kind: 'folder' | 'file') {
    creating.value = kind
    createValue.value = kind === 'folder' ? 'Новая папка' : 'Новый файл.txt'
    nextTick(() => {
        createInput.value?.focus()
        createInput.value?.select()
    })
}

async function commitCreate() {
    if (!creating.value) return
    const kind = creating.value
    const name = createValue.value.trim()
    creating.value = null
    createValue.value = ''
    if (!name) return
    try {
        const full = joinPath(path.value, name)
        if (kind === 'folder') await files.createFolder(full, scope.value)
        else await files.createFile(full, scope.value)
        await loadEntries()
    } catch (e) {
        flashStatus(e instanceof ApiError ? e.message : 'Ошибка создания')
    }
}

function cancelCreate() {
    creating.value = null
    createValue.value = ''
}

/* ───────── Переименование ───────── */
function startRename(entry: FileInfo) {
    renaming.value = entry.name
    renameValue.value = entry.name
    nextTick(() => {
        renameInput.value?.focus()
        renameInput.value?.select()
    })
}

async function commitRename() {
    if (!renaming.value) return
    const oldName = renaming.value
    const newName = renameValue.value.trim()
    renaming.value = null
    if (!newName || newName === oldName) return
    try {
        await files.move(
            joinPath(path.value, oldName),
            joinPath(path.value, newName),
            scope.value,
        )
        await loadEntries()
    } catch (e) {
        flashStatus(e instanceof ApiError ? e.message : 'Ошибка переименования')
    }
}

function cancelRename() {
    renaming.value = null
}

/* ───────── Удаление ───────── */
async function deleteSelected(permanent = false) {
    const names = [...selection.value]
    if (!names.length) return

    if (permanent) {
        const ok = await confirmDialog({
            title: 'Удалить навсегда?',
            message: names.length === 1
                ? `Файл «${names[0]}» будет удалён безвозвратно.`
                : `${names.length} объект(ов) будут удалены безвозвратно.`,
            confirmLabel: 'Удалить',
            danger: true,
        })
        if (!ok) return
    }

    for (const name of names) {
        try {
            await files.remove(joinPath(path.value, name), { permanent, scope: scope.value })
        } catch (e) {
            flashStatus(e instanceof ApiError ? e.message : `Ошибка удаления: ${name}`)
        }
    }
    selection.value = new Set()
    await loadEntries()
    updateTrashCount()
}

/* ───────── Буфер обмена ───────── */
function copySelection() {
    if (!selection.value.size) return
    clipboard.value = {
        paths: [...selection.value].map(n => joinPath(path.value, n)),
        scope: scope.value,
        cut: false,
    }
    flashStatus(`Скопировано: ${selection.value.size}`)
}

function cutSelection() {
    if (!selection.value.size) return
    clipboard.value = {
        paths: [...selection.value].map(n => joinPath(path.value, n)),
        scope: scope.value,
        cut: true,
    }
    flashStatus(`Вырезано: ${selection.value.size}`)
}

async function paste() {
    if (!clipboard.value) return
    if (clipboard.value.scope !== scope.value) {
        flashStatus('Невозможно вставить между разными областями')
        return
    }
    const { paths, cut } = clipboard.value
    for (const src of paths) {
        const name = src.split('/').pop()!
        const dest = joinPath(path.value, name)
        try {
            if (cut) await files.move(src, dest, scope.value)
            else await files.copy(src, dest, scope.value)
        } catch (e) {
            flashStatus(e instanceof ApiError ? e.message : 'Ошибка вставки')
        }
    }
    if (cut) clipboard.value = null
    await loadEntries()
}

/* ───────── Загрузка файлов ───────── */
async function uploadFiles(folder: string, fileList: FileList | File[]) {
    const arr = Array.from(fileList)
    for (const file of arr) {
        const upload = reactive({ name: file.name, progress: 0 })
        uploads.value.push(upload)
        try {
            await files.upload(folder, file, {
                scope: scope.value,
                overwrite: true,
                onProgress: (p) => { upload.progress = p },
            })
        } catch (e) {
            flashStatus(e instanceof ApiError ? e.message : `Ошибка загрузки: ${file.name}`)
        } finally {
            const idx = uploads.value.indexOf(upload)
            if (idx >= 0) uploads.value.splice(idx, 1)
        }
    }
    await loadEntries()
}

function openFilePicker() {
    fileInput.value?.click()
}

function onFileInputChange(e: Event) {
    const input = e.target as HTMLInputElement
    if (input.files?.length) uploadFiles(path.value, input.files)
    input.value = ''
}

/* ───────── Drag & Drop ───────── */
const INTERNAL_MIME = 'application/x-webos-files'

function onEntryDragStart(e: DragEvent, entry: FileInfo) {
    if (!selection.value.has(entry.name)) {
        selection.value = new Set([entry.name])
    }
    const paths = [...selection.value].map(n => joinPath(path.value, n))
    e.dataTransfer!.effectAllowed = 'move'
    e.dataTransfer!.setData(INTERNAL_MIME, JSON.stringify({
        paths,
        sourcePath: path.value,
        sourceScope: scope.value,
    }))
}

function onFolderDragOver(e: DragEvent, entry: FileInfo) {
    if (entry.type !== 'directory') return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer!.dropEffect = 'move'
    dragOver.value = entry.name
}

async function onFolderDrop(e: DragEvent, entry: FileInfo) {
    if (entry.type !== 'directory') return
    e.preventDefault()
    e.stopPropagation()
    dragOver.value = null

    const internal = e.dataTransfer!.getData(INTERNAL_MIME)
    if (internal) {
        try {
            const { paths, sourcePath } = JSON.parse(internal) as { paths: string[]; sourcePath: string }
            const destDir = joinPath(path.value, entry.name)
            if (sourcePath === destDir) return
            for (const src of paths) {
                const name = src.split('/').pop()!
                await files.move(src, joinPath(destDir, name), scope.value)
            }
            await loadEntries()
        } catch (e) {
            flashStatus(e instanceof ApiError ? e.message : 'Ошибка перемещения')
        }
    } else if (e.dataTransfer!.files.length) {
        await uploadFiles(joinPath(path.value, entry.name), e.dataTransfer!.files)
    }
}

function onContentDragEnter(e: DragEvent) {
    if (e.dataTransfer?.types.includes('Files')) {
        dragCounter++
        isExternalDragOver.value = true
    }
}

function onContentDragOver(e: DragEvent) {
    const types = e.dataTransfer?.types ?? []
    if (types.includes('Files') && !types.includes(INTERNAL_MIME)) {
        e.preventDefault()
        e.dataTransfer!.dropEffect = 'copy'
    }
}

function onContentDragLeave(e: DragEvent) {
    if (e.dataTransfer?.types.includes('Files')) {
        dragCounter--
        if (dragCounter <= 0) {
            dragCounter = 0
            isExternalDragOver.value = false
        }
    }
}

async function onContentDrop(e: DragEvent) {
    e.preventDefault()
    dragCounter = 0
    isExternalDragOver.value = false

    if (e.dataTransfer?.files.length) {
        await uploadFiles(path.value, e.dataTransfer.files)
    }
}

/* ───────── Контекстное меню ───────── */
function onContextMenu(e: MouseEvent, entry?: FileInfo) {
    if (isPicker.value) return // в пикере контекстное меню не нужно
    e.preventDefault()
    e.stopPropagation()
    if (entry) {
        if (!selection.value.has(entry.name)) {
            selection.value = new Set([entry.name])
        }
        contextMenu.value = { x: e.clientX, y: e.clientY, items: buildEntryMenu(entry) }
    } else {
        selection.value = new Set()
        contextMenu.value = { x: e.clientX, y: e.clientY, items: buildEmptyMenu() }
    }
}

function buildEntryMenu(entry: FileInfo): MenuItem[] {
    const items: MenuItem[] = []
    const isDir = entry.type === 'directory'

    if (isDir) {
        items.push({
            label: 'Открыть', icon: '📂', shortcut: 'Enter',
            action: () => openEntry(entry),
        })
    } else {
        items.push({
            label: 'Открыть', icon: '📄', shortcut: 'Enter',
            action: () => openEntry(entry),
        })
    }
    items.push({ divider: true } as MenuItem)
    items.push({
        label: 'Переименовать', icon: '✏️', shortcut: 'F2',
        action: () => startRename(entry),
    })
    items.push({
        label: 'Копировать', icon: '📋', shortcut: 'Ctrl+C',
        action: () => copySelection(),
    })
    items.push({
        label: 'Вырезать', icon: '✂️', shortcut: 'Ctrl+X',
        action: () => cutSelection(),
    })
    if (!isDir) {
        items.push({
            label: 'Скачать', icon: '⬇️',
            action: () => files.download(joinPath(path.value, entry.name), scope.value),
        })
    }
    items.push({
        label: 'Копировать путь', icon: '🔗',
        action: () => navigator.clipboard?.writeText(joinPath(path.value, entry.name)),
    })
    items.push({ divider: true } as MenuItem)
    items.push({
        label: 'Удалить в корзину', icon: '🗑️', shortcut: 'Del', danger: true,
        action: () => deleteSelected(false),
    })
    items.push({
        label: 'Удалить навсегда', icon: '❌', danger: true,
        action: () => deleteSelected(true),
    })

    return items
}

function buildEmptyMenu(): MenuItem[] {
    const items: MenuItem[] = [
        {
            label: 'Новая папка', icon: '📁',
            action: () => startCreate('folder'),
        },
        {
            label: 'Новый файл', icon: '📄',
            action: () => startCreate('file'),
        },
        {
            label: 'Загрузить файлы…', icon: '📤',
            action: openFilePicker,
        },
        { divider: true } as MenuItem,
    ]
    if (clipboard.value) {
        items.push({
            label: 'Вставить', icon: '📋', shortcut: 'Ctrl+V',
            action: paste,
        })
    }
    items.push({
        label: 'Обновить', icon: '🔄', shortcut: 'F5',
        action: refresh,
    })
    items.push({
        label: showHidden.value ? 'Скрыть скрытые' : 'Показать скрытые', icon: '👁️',
        action: () => { showHidden.value = !showHidden.value },
    })
    return items
}

/* ───────── Сортировка ───────── */
function setSort(key: typeof sortKey.value) {
    if (sortKey.value === key) {
        sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
    } else {
        sortKey.value = key
        sortDir.value = 'asc'
    }
}

function sortIndicator(key: typeof sortKey.value): string {
    if (sortKey.value !== key) return ''
    return sortDir.value === 'asc' ? ' ▲' : ' ▼'
}

/* ───────── Редактирование пути ───────── */
function startEditPath() {
    pathInput.value = path.value
    editPathMode.value = true
    nextTick(() => {
        const input = document.querySelector('.fm__path-input') as HTMLInputElement
        input?.focus()
        input?.select()
    })
}

async function commitPath() {
    const newPath = pathInput.value.trim()
    editPathMode.value = false
    if (!newPath || !newPath.startsWith('/')) return
    await navigate(newPath)
}

/* ───────── Корзина: операции ───────── */
async function restoreTrash(id: string) {
    try {
        await trash.restore(id)
        await loadTrash()
    } catch (e) {
        flashStatus(e instanceof ApiError ? e.message : 'Ошибка восстановления')
    }
}

async function removeTrashPermanently(id: string) {
    const item = trashItems.value.find(t => t.id === id)
    const ok = await confirmDialog({
        title: 'Удалить навсегда?',
        message: `Файл «${item?.name ?? 'файл'}» будет удалён безвозвратно.`,
        confirmLabel: 'Удалить',
        danger: true,
    })
    if (!ok) return

    try {
        await trash.remove(id)
        await loadTrash()
    } catch (e) {
        flashStatus(e instanceof ApiError ? e.message : 'Ошибка удаления')
    }
}

async function emptyTrash() {
    const ok = await confirmDialog({
        title: 'Очистить корзину?',
        message: 'Все файлы в корзине будут удалены навсегда.\nЭто действие нельзя отменить.',
        confirmLabel: 'Очистить',
        cancelLabel: 'Отмена',
        danger: true,
    })
    if (!ok) return

    try {
        await trash.empty()
        await loadTrash()
    } catch (e) {
        flashStatus(e instanceof ApiError ? e.message : 'Ошибка очистки')
    }
}

/* ───────── Клавиатура ───────── */
function onKeydown(e: KeyboardEvent) {
    if (renaming.value || creating.value) return

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        selectAll()
        return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        copySelection()
        return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
        e.preventDefault()
        cutSelection()
        return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault()
        void paste()
        return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
            ; (document.querySelector('.fm__search') as HTMLInputElement | null)?.focus()
        return
    }
    if (e.key === 'Delete' && selection.value.size) {
        e.preventDefault()
        void deleteSelected(false)
        return
    }
    if (e.key === 'F2' && selection.value.size === 1) {
        e.preventDefault()
        const entry = entries.value.find(x => x.name === [...selection.value][0])
        if (entry) startRename(entry)
        return
    }
    if (e.key === 'F5') {
        e.preventDefault()
        void refresh()
        return
    }
    if (e.key === 'Backspace' && canGoUp.value && !pickMode.value) {
        e.preventDefault()
        void goUp()
        return
    }
    if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        void goBack()
        return
    }
    if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault()
        void goForward()
        return
    }
    if (e.key === 'Enter' && selection.value.size === 1) {
        const entry = entries.value.find(x => x.name === [...selection.value][0])
        if (entry) void openEntry(entry)
        return
    }
    if (e.key === 'Escape') {
        selection.value = new Set()
        contextMenu.value = null
    }
}

/* ───────── Вспомогательное ───────── */
let statusTimer: number | undefined
function flashStatus(msg: string) {
    status.value = msg
    clearTimeout(statusTimer)
    statusTimer = window.setTimeout(() => { status.value = '' }, 3000)
}

async function updateTrashCount() {
    try {
        trashCount.value = (await trash.list()).length
    } catch { /* ignore */ }
}

/* ───────── Жизненный цикл ───────── */
onMounted(async () => {
    await loadEntries()
    void updateTrashCount()
    try {
        const session = await auth.me()
        isAdmin.value = session.user.role === 'admin'
    } catch {
        isAdmin.value = false
    }
    ; (document.querySelector('.fm') as HTMLElement | null)?.focus()
})

onMounted(async () => {
    // пикер стартует с заданной папки/области
    if (props.pick?.scope) scope.value = props.pick.scope
    if (props.pick?.initialPath) path.value = props.pick.initialPath
    history.value = [{ path: path.value, scope: scope.value }]
    historyIndex.value = 0

    await loadEntries()
    void updateTrashCount()
    try {
        const session = await auth.me()
        isAdmin.value = session.user.role === 'admin'
    } catch {
        isAdmin.value = false
    }
    ; (document.querySelector('.fm') as HTMLElement | null)?.focus()
})

onBeforeUnmount(() => {
    clearTimeout(statusTimer)
    // Если окно закрыли крестиком — считаем это отменой
    if (isPicker.value) completePick(process.pid, null)
})

onBeforeUnmount(() => {
    clearTimeout(statusTimer)
})

process.setTitle('Проводник')
</script>

<template>
    <WindowFrame>
        <div class="fm" tabindex="0" @keydown="onKeydown">
            <!-- ─── Боковая панель ─── -->
            <aside class="fm__sidebar">
                <div class="fm__side-title">Места</div>

                <button class="fm__side-item" :class="{ active: !isTrash && scope === 'home' }"
                    @click="navigate('/', 'home')">
                    <span>🏠</span><span>Домашняя</span>
                </button>

                <button v-if="isAdmin" class="fm__side-item" :class="{ active: !isTrash && scope === 'system' }"
                    @click="navigate('/', 'system')">
                    <span>🖥️</span><span>Система</span>
                </button>

                <div class="fm__side-divider" />

                <button v-if="!isPicker" class="fm__side-item" :class="{ active: isTrash }" @click="openTrash">
                    <span>🗑️</span>
                    <span>Корзина</span>
                    <span v-if="trashCount > 0" class="fm__badge">{{ trashCount }}</span>
                </button>
            </aside>

            <!-- ─── Основная область ─── -->
            <main class="fm__main">
                <div v-if="isPicker" class="fm__pick-banner">
                    <div class="fm__pick-title">{{ pickTitle }}</div>
                    <input v-if="pickMode === 'save'" v-model="pickFileName" class="fm__pick-input"
                        placeholder="Имя файла" spellcheck="false" @keydown.enter="confirmPick"
                        @keydown.escape="cancelPick" />
                    <div class="fm__pick-actions">
                        <button class="fm__pick-btn fm__pick-btn--cancel" @click="cancelPick">Отмена</button>
                        <button class="fm__pick-btn fm__pick-btn--confirm" :disabled="!canConfirmPick"
                            @click="confirmPick">{{ confirmPickLabel }}</button>
                    </div>
                </div>
                <!-- Тулбар -->
                <div class="fm__toolbar">
                    <div class="fm__nav-buttons">
                        <button class="fm__btn" :disabled="!canGoBack || isTrash" title="Назад (Alt+←)"
                            @click="goBack">←</button>
                        <button class="fm__btn" :disabled="!canGoForward || isTrash" title="Вперёд (Alt+→)"
                            @click="goForward">→</button>
                        <button class="fm__btn" :disabled="!canGoUp || isTrash" title="Наверх (Backspace)"
                            @click="goUp">↑</button>
                        <button class="fm__btn" title="Обновить (F5)" @click="refresh">↻</button>
                    </div>

                    <!-- Адресная строка / хлебные крошки -->
                    <div class="fm__address">
                        <template v-if="isTrash">
                            <span class="fm__address-trash">🗑️ Корзина</span>
                        </template>
                        <template v-else-if="editPathMode">
                            <input v-model="pathInput" class="fm__path-input" spellcheck="false"
                                @keydown.enter="commitPath" @keydown.escape="editPathMode = false" @blur="commitPath" />
                        </template>
                        <template v-else>
                            <button v-for="(crumb, i) in breadcrumbs" :key="crumb.path" class="fm__crumb"
                                :class="{ 'fm__crumb--last': i === breadcrumbs.length - 1 }"
                                @click="navigate(crumb.path)">
                                <span v-if="i > 0" class="fm__crumb-sep">/</span>
                                <span>{{ crumb.label }}</span>
                            </button>
                            <button class="fm__btn fm__btn--tiny" title="Ввести путь вручную (Ctrl+L)"
                                @click="startEditPath">✎</button>
                        </template>
                    </div>

                    <!-- Поиск -->
                    <div class="fm__search-wrap">
                        <span class="fm__search-icon">🔍</span>
                        <input v-model="searchQuery" class="fm__search" placeholder="Поиск…" spellcheck="false" />
                    </div>

                    <!-- Действия -->
                    <div class="fm__actions">
                        <template v-if="!isPicker">
                            <button class="fm__btn" title="Новая папка" @click="startCreate('folder')">📁+</button>
                            <button class="fm__btn" title="Загрузить файлы" @click="openFilePicker">📤</button>
                        </template>
                        <button class="fm__btn" :title="viewMode === 'list' ? 'Сетка' : 'Список'"
                            @click="viewMode = viewMode === 'list' ? 'grid' : 'list'">{{ viewMode === 'list' ? '▦' : '☰' }}</button>
                    </div>
                </div>

                <!-- Контент -->
                <div class="fm__content" :class="{ 'fm__content--dragover': isExternalDragOver }"
                    @click="onBackgroundClick" @contextmenu="onContextMenu($event)" @dragenter="onContentDragEnter"
                    @dragover="onContentDragOver" @dragleave="onContentDragLeave" @drop="onContentDrop">
                    <!-- Состояния -->
                    <div v-if="loading" class="fm__state">Загрузка…</div>
                    <div v-else-if="error" class="fm__state fm__state--error">{{ error }}</div>

                    <!-- Корзина -->
                    <template v-else-if="isTrash">
                        <div v-if="!trashItems.length" class="fm__state">Корзина пуста</div>
                        <div v-else class="fm__trash-list">
                            <div v-for="item in trashItems" :key="item.id" class="fm__trash-row">
                                <FileIcon :name="item.name" type="file" />
                                <div class="fm__trash-name">{{ item.name }}</div>
                                <div class="fm__trash-path">{{ item.originalPath }}</div>
                                <div class="fm__trash-date">{{ formatDate(item.deletedAt) }}</div>
                                <button class="fm__btn" title="Восстановить" @click="restoreTrash(item.id)">↩</button>
                                <button class="fm__btn fm__btn--danger" title="Удалить навсегда"
                                    @click="removeTrashPermanently(item.id)">✕</button>
                            </div>
                            <div class="fm__trash-footer">
                                <button class="fm__btn fm__btn--danger" @click="emptyTrash">Очистить корзину</button>
                            </div>
                        </div>
                    </template>

                    <!-- Обычный просмотр -->
                    <template v-else>
                        <!-- Пустая папка -->
                        <div v-if="!visibleEntries.length && !creating && !searchQuery" class="fm__state">
                            Папка пуста. Перетащите сюда файлы или нажмите 📤.
                        </div>

                        <!-- Список -->
                        <div v-else-if="viewMode === 'list'" class="fm__list">
                            <div class="fm__list-header">
                                <div class="fm__col fm__col--name" @click.stop="setSort('name')">
                                    Имя{{ sortIndicator('name') }}
                                </div>
                                <div class="fm__col fm__col--size" @click.stop="setSort('size')">
                                    Размер{{ sortIndicator('size') }}
                                </div>
                                <div class="fm__col fm__col--mtime" @click.stop="setSort('mtime')">
                                    Изменён{{ sortIndicator('mtime') }}
                                </div>
                            </div>

                            <!-- Строка создания -->
                            <div v-if="creating" class="fm__row fm__row--creating">
                                <div class="fm__col fm__col--name">
                                    <FileIcon :name="creating === 'folder' ? 'folder' : 'file'"
                                        :type="creating === 'folder' ? 'directory' : 'file'" />
                                    <input ref="createInput" v-model="createValue" class="fm__rename-input"
                                        spellcheck="false" @keydown.enter="commitCreate" @keydown.escape="cancelCreate"
                                        @blur="commitCreate" />
                                </div>
                                <div class="fm__col fm__col--size" />
                                <div class="fm__col fm__col--mtime" />
                            </div>

                            <!-- Строки файлов -->
                            <div v-for="entry in visibleEntries" :key="entry.name" class="fm__row" :class="{
                                selected: selection.has(entry.name),
                                'drag-over': dragOver === entry.name,
                            }" data-entry draggable="true" @click="selectEntry(entry, $event)"
                                @dblclick.stop="openEntry(entry)" @contextmenu="onContextMenu($event, entry)"
                                @dragstart="onEntryDragStart($event, entry)" @dragover="onFolderDragOver($event, entry)"
                                @dragleave="dragOver = null" @drop="onFolderDrop($event, entry)">
                                <div class="fm__col fm__col--name">
                                    <FileIcon :name="entry.name" :type="entry.type" :is-symlink="entry.isSymlink" />
                                    <template v-if="renaming === entry.name">
                                        <input ref="renameInput" v-model="renameValue" class="fm__rename-input"
                                            spellcheck="false" @keydown.enter="commitRename"
                                            @keydown.escape="cancelRename" @blur="commitRename" @click.stop />
                                    </template>
                                    <template v-else>
                                        <span class="fm__name">{{ entry.name }}</span>
                                        <span v-if="entry.isSymlink" class="fm__symlink-tag">симлинк</span>
                                    </template>
                                </div>
                                <div class="fm__col fm__col--size">
                                    {{ entry.type === 'file' ? formatSize(entry.size) : '—' }}
                                </div>
                                <div class="fm__col fm__col--mtime">
                                    {{ formatDate(entry.mtime) }}
                                </div>
                            </div>
                        </div>

                        <!-- Сетка -->
                        <div v-else class="fm__grid">
                            <div v-if="creating" class="fm__card fm__card--creating">
                                <div class="fm__card-icon">
                                    <FileIcon :name="creating === 'folder' ? 'folder' : 'file'"
                                        :type="creating === 'folder' ? 'directory' : 'file'" />
                                </div>
                                <input ref="createInput" v-model="createValue"
                                    class="fm__rename-input fm__rename-input--card" spellcheck="false"
                                    @keydown.enter="commitCreate" @keydown.escape="cancelCreate" @blur="commitCreate" />
                            </div>

                            <div v-for="entry in visibleEntries" :key="entry.name" class="fm__card" :class="{
                                selected: selection.has(entry.name),
                                'drag-over': dragOver === entry.name,
                            }" data-entry draggable="true" @click="selectEntry(entry, $event)"
                                @dblclick.stop="openEntry(entry)" @contextmenu="onContextMenu($event, entry)"
                                @dragstart="onEntryDragStart($event, entry)" @dragover="onFolderDragOver($event, entry)"
                                @dragleave="dragOver = null" @drop="onFolderDrop($event, entry)">
                                <div class="fm__card-icon">
                                    <FileIcon :name="entry.name" :type="entry.type" :is-symlink="entry.isSymlink" />
                                </div>
                                <template v-if="renaming === entry.name">
                                    <input ref="renameInput" v-model="renameValue"
                                        class="fm__rename-input fm__rename-input--card" spellcheck="false"
                                        @keydown.enter="commitRename" @keydown.escape="cancelRename"
                                        @blur="commitRename" @click.stop />
                                </template>
                                <template v-else>
                                    <div class="fm__card-name">{{ entry.name }}</div>
                                </template>
                            </div>
                        </div>
                    </template>

                    <!-- Оверлей drag&drop -->
                    <div v-if="isExternalDragOver" class="fm__dropzone">
                        <div class="fm__dropzone-icon">📥</div>
                        <div class="fm__dropzone-text">Отпустите файлы для загрузки</div>
                    </div>
                </div>

                <!-- Статус-бар -->
                <footer class="fm__status">
                    <span v-if="status" class="fm__status-msg">{{ status }}</span>
                    <template v-else-if="!isTrash">
                        <span>Элементов: {{ visibleEntries.length }}</span>
                        <template v-if="selectedCount > 0">
                            <span class="fm__status-sep">·</span>
                            <span>Выбрано: {{ selectedCount }}</span>
                            <span class="fm__status-sep">·</span>
                            <span>{{ formatSize(selectedSize) }}</span>
                        </template>
                    </template>
                </footer>
            </main>

            <!-- Скрытый input для выбора файлов -->
            <input ref="fileInput" type="file" multiple hidden @change="onFileInputChange" />

            <!-- Контекстное меню -->
            <ContextMenu v-if="contextMenu" :x="contextMenu.x" :y="contextMenu.y" :items="contextMenu.items"
                @close="contextMenu = null" />

            <!-- Очередь загрузок -->
            <div v-if="uploads.length" class="fm__uploads">
                <div v-for="u in uploads" :key="u.name" class="fm__upload">
                    <div class="fm__upload-name">{{ u.name }}</div>
                    <div class="fm__upload-bar">
                        <div class="fm__upload-fill" :style="{ width: Math.round(u.progress * 100) + '%' }" />
                    </div>
                </div>
            </div>
        </div>
    </WindowFrame>
</template>

<style scoped lang="scss">
.fm {
    --bg: #1e1e1e;
    --bg-panel: #252525;
    --bg-hover: #2d2d2d;
    --bg-selected: #2a4a6e;
    --text: #e3e3e3;
    --text-muted: #8a8a8a;
    --border: #3a3a3a;
    --accent: #4a9eff;

    display: flex;
    height: 100%;
    background: var(--bg);
    color: var(--text);
    font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
    outline: none;
}

/* ─── Sidebar ─── */
.fm__sidebar {
    width: 200px;
    flex-shrink: 0;
    background: var(--bg-panel);
    border-right: 1px solid var(--border);
    overflow-y: auto;
    padding: 8px 6px;
}

.fm__side-title {
    padding: 6px 10px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-muted);
    font-weight: 600;
}

.fm__side-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 10px;
    margin: 1px 0;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--text);
    font: inherit;
    cursor: pointer;
    text-align: left;
    transition: background 0.1s;

    &:hover {
        background: var(--bg-hover);
    }

    &.active {
        background: var(--bg-selected);
    }
}

.fm__badge {
    margin-left: auto;
    padding: 1px 7px;
    background: #4a9eff;
    color: #fff;
    border-radius: 9px;
    font-size: 11px;
    font-weight: 600;
}

.fm__side-divider {
    height: 1px;
    background: var(--border);
    margin: 8px 4px;
}

/* ─── Main ─── */
.fm__main {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
}

/* Toolbar */
.fm__toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    background: var(--bg-panel);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
}

.fm__nav-buttons {
    display: flex;
    gap: 2px;
}

.fm__btn {
    min-width: 28px;
    height: 28px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: 4px;
    background: transparent;
    color: var(--text);
    font-size: 14px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background 0.1s;

    &:hover:not(:disabled) {
        background: var(--bg-hover);
    }

    &:disabled {
        opacity: 0.3;
        cursor: default;
    }

    &--tiny {
        min-width: 22px;
        height: 22px;
        font-size: 12px;
    }

    &--danger {
        color: #ff8a80;
    }
}

.fm__address {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    padding: 2px 6px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 4px;
    overflow-x: auto;
    white-space: nowrap;
    height: 28px;
    overflow: hidden;
}

.fm__address-trash {
    color: var(--text-muted);
    font-style: italic;
}

.fm__crumb {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 5px;
    border: none;
    border-radius: 3px;
    background: transparent;
    color: var(--text);
    font: inherit;
    cursor: pointer;
    overflow: none;

    &:hover {
        background: var(--bg-hover);
    }

    &--last {
        color: var(--accent);
        font-weight: 500;
    }
}

.fm__crumb-sep {
    color: var(--text-muted);
    margin-right: 2px;
}

.fm__path-input {
    flex: 1;
    min-width: 100px;
    padding: 2px 4px;
    background: transparent;
    border: none;
    outline: none;
    color: var(--text);
    font: inherit;
}

.fm__search-wrap {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 4px;
    height: 28px;
    width: 180px;
    flex-shrink: 0;
}

.fm__search-icon {
    font-size: 12px;
    opacity: 0.6;
}

.fm__search {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    outline: none;
    color: var(--text);
    font: inherit;
}

.fm__actions {
    display: flex;
    gap: 2px;
}

/* Content */
.fm__content {
    flex: 1;
    overflow: auto;
    position: relative;
    background: var(--bg);

    &--dragover {
        outline: 2px dashed var(--accent);
        outline-offset: -6px;
    }
}

.fm__state {
    padding: 60px 20px;
    text-align: center;
    color: var(--text-muted);
    font-size: 14px;

    &--error {
        color: #ff8a80;
    }
}

/* List */
.fm__list {
    width: 100%;
}

.fm__list-header {
    display: grid;
    grid-template-columns: 1fr 110px 160px;
    padding: 0 12px;
    background: var(--bg-panel);
    border-bottom: 1px solid var(--border);
    position: sticky;
    top: 0;
    z-index: 1;
}

.fm__col {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px 6px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.fm__list-header .fm__col {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    color: var(--text-muted);
    font-weight: 600;
    cursor: pointer;
    user-select: none;

    &:hover {
        color: var(--text);
    }
}

.fm__col--size {
    justify-content: flex-end;
    text-align: right;
}

.fm__col--mtime {
    color: var(--text-muted);
    font-size: 12px;
}

.fm__row {
    display: grid;
    grid-template-columns: 1fr 110px 160px;
    padding: 0 12px;
    cursor: default;
    user-select: none;
    border-bottom: 1px solid transparent;

    &:hover {
        background: var(--bg-hover);
    }

    &.selected {
        background: var(--bg-selected);
    }

    &.drag-over {
        background: #34495e;
        outline: 1px dashed var(--accent);
        outline-offset: -2px;
    }

    &--creating {
        background: var(--bg-hover);
    }
}

.fm__name {
    overflow: hidden;
    text-overflow: ellipsis;
}

.fm__symlink-tag {
    font-size: 10px;
    color: var(--text-muted);
    background: var(--bg-panel);
    padding: 1px 5px;
    border-radius: 3px;
    margin-left: 4px;
}

.fm__rename-input {
    flex: 1;
    min-width: 60px;
    padding: 1px 4px;
    background: var(--bg);
    border: 1px solid var(--accent);
    border-radius: 3px;
    color: var(--text);
    font: inherit;
    outline: none;
}

.fm__rename-input--card {
    width: 100%;
    text-align: center;
}

/* Grid */
.fm__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
    gap: 8px;
    padding: 12px;
}

.fm__card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 10px 6px;
    border-radius: 6px;
    cursor: default;
    user-select: none;
    transition: background 0.1s;

    &:hover {
        background: var(--bg-hover);
    }

    &.selected {
        background: var(--bg-selected);
    }

    &.drag-over {
        background: #34495e;
        outline: 1px dashed var(--accent);
    }

    &--creating {
        background: var(--bg-hover);
    }
}

.fm__card-icon {
    font-size: 32px;
    line-height: 1;
}

.fm__card-name {
    font-size: 12px;
    text-align: center;
    word-break: break-word;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
}

/* Trash */
.fm__trash-list {
    padding: 8px;
}

.fm__trash-row {
    display: grid;
    grid-template-columns: 24px 1fr 1fr 130px auto auto;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--border);

    &:hover {
        background: var(--bg-hover);
    }
}

.fm__trash-name {
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
}

.fm__trash-path {
    color: var(--text-muted);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
}

.fm__trash-date {
    color: var(--text-muted);
    font-size: 12px;
}

.fm__trash-footer {
    padding: 12px 10px;
    text-align: right;
}

/* Status */
.fm__status {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    background: var(--bg-panel);
    border-top: 1px solid var(--border);
    font-size: 12px;
    color: var(--text-muted);
    flex-shrink: 0;
    min-height: 24px;
}

.fm__status-sep {
    opacity: 0.5;
}

.fm__status-msg {
    color: var(--accent);
}

/* Dropzone */
.fm__dropzone {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    background: rgba(74, 158, 255, 0.15);
    border: 2px dashed var(--accent);
    pointer-events: none;
    z-index: 5;
}

.fm__dropzone-icon {
    font-size: 48px;
}

.fm__dropzone-text {
    font-size: 16px;
    font-weight: 500;
    color: var(--accent);
}

/* Uploads */
.fm__uploads {
    position: absolute;
    right: 12px;
    bottom: 40px;
    width: 260px;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 10px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
    z-index: 10;
}

.fm__upload {
    margin-bottom: 8px;

    &:last-child {
        margin-bottom: 0;
    }
}

.fm__upload-name {
    font-size: 12px;
    margin-bottom: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.fm__upload-bar {
    height: 4px;
    background: var(--bg);
    border-radius: 2px;
    overflow: hidden;
}

.fm__upload-fill {
    height: 100%;
    background: var(--accent);
    transition: width 0.15s;
}

.fm__pick-banner {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: #2a3a4a;
    border-bottom: 1px solid #3a4a5a;
    flex-shrink: 0;
}

.fm__pick-title {
    font-weight: 500;
    color: #d0e0f0;
    white-space: nowrap;
}

.fm__pick-input {
    flex: 1;
    min-width: 120px;
    padding: 4px 8px;
    background: #1e1e1e;
    border: 1px solid #4a5a6a;
    border-radius: 4px;
    color: #e3e3e3;
    font: inherit;
    outline: none;

    &:focus {
        border-color: #4a9eff;
    }
}

.fm__pick-actions {
    display: flex;
    gap: 6px;
    margin-left: auto;
}

.fm__pick-btn {
    padding: 5px 14px;
    border: 1px solid #4a5a6a;
    border-radius: 4px;
    background: transparent;
    color: #e3e3e3;
    font: inherit;
    cursor: pointer;
    transition: background 0.1s;

    &:hover:not(:disabled) {
        background: #3a4a5a;
    }

    &:disabled {
        opacity: 0.4;
        cursor: default;
    }

    &--confirm {
        background: #2d6cb5;
        border-color: #3d7cc5;

        &:hover:not(:disabled) {
            background: #3d7cc5;
        }
    }

    &--cancel {
        color: #e3e3e3;
    }
}
</style>