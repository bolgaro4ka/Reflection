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

const places: Record<string, { path: string, name: string, icon: string }> = {
    'downloads': { 'path': '/downloads', 'name': 'Загрузки', 'icon': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M12,16L7,11L8.4,9.55l2.6,2.6V4h2v8.15l2.6-2.6L17,11l-5,5ZM6,20q-0.82,0-1.41-0.59T4,18V15H6v3H18V15h2v3q0,0.82-0.59,1.41T18,20H6Z"/></svg>' },
    'images': { 'path': '/images', 'name': 'Изображения', 'icon': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M5,21q-0.83,0-1.41-0.59T3,19V5Q3,4.17 3.59,3.59T5,3H19q0.83,0 1.41,0.59T21,5V19q0,0.82-0.59,1.41T19,21H5Zm0-2H19V5H5V19Zm1-2H18l-3.75-5l-3,4L9,13L6,17ZM5,19V5V19Z"/></svg>' },
    'docs': { 'path': '/docs', 'name': 'Документы', 'icon': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M7,22q-0.82,0-1.41-0.59T5,20V4Q5,3.17 5.59,2.59T7,2h6.18q0.4,0 0.76,0.15t0.64,0.43l3.85,3.85Q18.7,6.7 18.85,7.06T19,7.82V20q0,0.82-0.59,1.41T17,22H7ZM11,4H7V20H17V10H14q-1.25,0-2.13-0.88T11,7V4Zm2,0V7q0,0.43 0.29,0.71T14,8h3V7.82L13.18,4H13ZM10,19q-0.42,0-0.71-0.29Q9,18.43 9,18t0.29-0.71Q9.58,17 10,17h2q0.43,0 0.71,0.29T13,18t-0.29,0.71T12,19H10Zm0-4q-0.42,0-0.71-0.29T9,14t0.29-0.71Q9.58,13 10,13h4q0.43,0 0.71,0.29T15,14t-0.29,0.71T14,15H10Z"/></svg>' },
    'music': { 'path': '/music', 'name': 'Музыка', 'icon': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M3.18,19.83Q2,18.65 2,17t1.18-2.83T6,13q0.58,0 1.06,0.14T8,13.55V5L20,3V15q0,1.65-1.18,2.82T16,19t-2.82-1.18T12,15t1.18-2.83T16,11q0.57,0 1.06,0.14T18,11.55V7.43L10,9v8q0,1.65-1.17,2.82T6,21T3.18,19.83Z"/></svg>' },
    'videos': { 'path': '/videos', 'name': 'Видео', 'icon': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M11.5,14.5l7-4.5l-7-4.5v9ZM8,18q-0.82,0-1.41-0.59T6,16V4Q6,3.17 6.59,2.59T8,2H20q0.83,0 1.41,0.59T22,4V16q0,0.82-0.59,1.41T20,18H8Zm0-2H20V4H8V16ZM4,22q-0.82,0-1.41-0.59T2,20V6H4V20H18v2H4ZM8,4V16V4Z"/></svg>' },
    'desktop': { 'path': '/desktop', 'name': 'Рабочий стол', 'icon': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M8,21V19h2V17H4q-0.82,0-1.41-0.59T2,15V5Q2,4.17 2.59,3.59T4,3H20q0.83,0 1.41,0.59T22,5V15q0,0.82-0.59,1.41T20,17H14v2h2v2H8ZM4,15H20V5H4V15Zm0,0V5V15Z"/></svg>' },
}

/* ───────── Состояние ───────── */
const path = ref(props.initialPath)
const scope = ref<Scope>(props.initialScope)
const active = ref<string | null>('')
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
            label: 'Открыть', shortcut: 'Enter',
            action: () => openEntry(entry),
        })
    } else {
        items.push({
            label: 'Открыть', shortcut: 'Enter',
            action: () => openEntry(entry),
        })
    }
    items.push({ divider: true } as MenuItem)
    items.push({
        label: 'Переименовать', shortcut: 'F2',
        action: () => startRename(entry),
    })
    items.push({
        label: 'Копировать', shortcut: 'Ctrl+C',
        action: () => copySelection(),
    })
    items.push({
        label: 'Вырезать', shortcut: 'Ctrl+X',
        action: () => cutSelection(),
    })
    if (!isDir) {
        items.push({
            label: 'Скачать',
            action: () => files.download(joinPath(path.value, entry.name), scope.value),
        })
    }
    items.push({
        label: 'Копировать путь',
        action: () => navigator.clipboard?.writeText(joinPath(path.value, entry.name)),
    })
    items.push({ divider: true } as MenuItem)
    items.push({
        label: 'Удалить в корзину', shortcut: 'Del', danger: true,
        action: () => deleteSelected(false),
    })
    items.push({
        label: 'Удалить навсегда', danger: true,
        action: () => deleteSelected(true),
    })

    return items
}

function buildEmptyMenu(): MenuItem[] {
    const items: MenuItem[] = [
        {
            label: 'Новая папка',
            action: () => startCreate('folder'),
        },
        {
            label: 'Новый файл',
            action: () => startCreate('file'),
        },
        {
            label: 'Загрузить файлы…',
            action: openFilePicker,
        },
        { divider: true } as MenuItem,
    ]
    if (clipboard.value) {
        items.push({
            label: 'Вставить', shortcut: 'Ctrl+V',
            action: paste,
        })
    }
    items.push({
        label: 'Обновить', shortcut: 'F5',
        action: refresh,
    })
    items.push({
        label: showHidden.value ? 'Скрыть скрытые' : 'Показать скрытые',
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
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                        fill="#e3e3e3">
                        <path d="M6,19H9V13h6v6h3V10L12,5.5L6,10v9ZM4,21V9l8-6l8,6V21H13V15H11v6H4Zm8-8.75Z" />
                    </svg><span>Домашняя</span>
                </button>

                <button v-if="isAdmin" class="fm__side-item" :class="{ active: !isTrash && scope === 'system' }"
                    @click="navigate('/', 'system')">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                        fill="#e3e3e3">
                        <path
                            d="M7.5,6Q6.88,6 6.44,6.44T6,7.5T6.44,8.56T7.5,9T8.56,8.56T9,7.5T8.56,6.44T7.5,6Zm0,10q-0.63,0-1.06,0.44T6,17.5t0.44,1.06T7.5,19t1.06-0.44T9,17.5T8.56,16.44T7.5,16ZM4,3H20q0.43,0 0.71,0.29T21,4v7q0,0.42-0.29,0.71T20,12H4q-0.42,0-0.71-0.29Q3,11.43 3,11V4Q3,3.57 3.29,3.29T4,3ZM5,5v5H19V5H5ZM4,13H20q0.43,0 0.71,0.29T21,14v7q0,0.43-0.29,0.71T20,22H4q-0.42,0-0.71-0.29Q3,21.43 3,21V14q0-0.43 0.29-0.71T4,13Zm1,2v5H19V15H5ZM5,5v5V5ZM5,15v5V15Z" />
                    </svg><span>Система</span>
                </button>

                <div class="fm__side-divider" />

                <button v-if="!isPicker" class="fm__side-item" :class="{ active: isTrash }" @click="openTrash">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                        fill="#e3e3e3">
                        <path
                            d="M7,21q-0.82,0-1.41-0.59T5,19V6H4V4H9V3h6V4h5V6H19V19q0,0.82-0.59,1.41T17,21H7ZM17,6H7V19H17V6ZM9,17h2V8H9v9Zm4,0h2V8H13v9ZM7,6V19V6Z" />
                    </svg>
                    <span>Корзина</span>
                    <span v-if="trashCount > 0" class="fm__badge">{{ trashCount }}</span>
                </button>

                <div class="fm__side-divider" />

                <button class="fm__side-item" v-for="item, key in places"
                    :class="{ active: !isTrash && active == key && path == item['path'] }"
                    @click="active = key; navigate(item['path'])">
                    <div v-html="item['icon']" style="height: 24px;"></div><span>{{ item['name'] }}</span>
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
                            @click="goBack"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                                width="24px" fill="#e3e3e3">
                                <path d="M7.83,13l5.6,5.6L12,20L4,12l8-8l1.43,1.4L7.83,11H20v2H7.83Z" />
                            </svg></button>
                        <button class="fm__btn" :disabled="!canGoForward || isTrash" title="Вперёд (Alt+→)"
                            @click="goForward"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                                width="24px" fill="#e3e3e3">
                                <path d="M16.18,13H4V11H16.18l-5.6-5.6L12,4l8,8l-8,8l-1.42-1.4l5.6-5.6Z" />
                            </svg></button>
                        <button class="fm__btn" :disabled="!canGoUp || isTrash" title="Наверх (Backspace)"
                            @click="goUp"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                                width="24px" fill="#e3e3e3">
                                <path d="M11,20V7.82l-5.6,5.6L4,12l8-8l8,8l-1.4,1.42L13,7.82V20H11Z" />
                            </svg></button>
                        <button class="fm__btn" title="Обновить (F5)" @click="refresh"><svg
                                xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                                fill="#e3e3e3">
                                <path
                                    d="M12,20q-3.35,0-5.68-2.32T4,12T6.33,6.32T12,4q1.73,0 3.3,0.71Q16.88,5.43 18,6.75V4h2v7H13V9h4.2q-0.8-1.4-2.19-2.2T12,6Q9.5,6 7.75,7.75T6,12t1.75,4.25T12,18q1.93,0 3.48-1.1T17.65,14h2.1q-0.7,2.65-2.85,4.32T12,20Z" />
                            </svg></button>
                    </div>

                    <!-- Адресная строка / хлебные крошки -->
                    <div class="fm__address">
                        <template v-if="isTrash">
                            <div class="fm__address-trash">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="12px" width="12px"
                                    fill="#e3e3e3">
                                    <path
                                        d="M7,21q-0.82,0-1.41-0.59T5,19V6H4V4H9V3h6V4h5V6H19V19q0,0.82-0.59,1.41T17,21H7ZM17,6H7V19H17V6ZM9,17h2V8H9v9Zm4,0h2V8H13v9ZM7,6V19V6Z" />
                                </svg>

                                <p>Корзина</p>
                            </div>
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
                                @click="startEditPath"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"
                                    height="12px" width="12px" fill="#e3e3e3">
                                    <path
                                        d="M5,21q-0.83,0-1.41-0.59T3,19V5Q3,4.17 3.59,3.59T5,3h8.93l-2,2H5V19H19V12.05l2-2V19q0,0.82-0.59,1.41T19,21H5Zm7-9ZM9,15V10.75l9.18-9.18q0.3-0.3 0.68-0.45q0.38-0.15 0.75-0.15q0.4,0 0.76,0.15q0.36,0.15 0.66,0.45L22.43,3q0.28,0.3 0.43,0.66T23,4.4T22.86,5.14T22.43,5.8L13.25,15H9ZM21.03,4.4L19.63,3l1.4,1.4ZM11,13h1.4l5.8-5.8L17.5,6.5L16.78,5.8L11,11.58V13Zm6.5-6.5L16.78,5.8L17.5,6.5l0.7,0.7L17.5,6.5Z" />
                                </svg></button>
                        </template>
                    </div>

                    <!-- Поиск -->
                    <div class="fm__search-wrap">
                        <svg class="fm__search-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"
                            height="12px" width="12px" fill="#e3e3e3">
                            <path
                                d="M19.6,21l-6.3-6.3q-0.75,0.6-1.72,0.95T9.5,16q-2.72,0-4.61-1.89Q3,12.23 3,9.5Q3,6.77 4.89,4.89T9.5,3t4.61,1.89T16,9.5q0,1.1-0.35,2.07T14.7,13.3L21,19.6L19.6,21ZM9.5,14q1.88,0 3.19-1.31T14,9.5T12.69,6.31T9.5,5T6.31,6.31T5,9.5t1.31,3.19T9.5,14Z" />
                        </svg>
                        <input v-model="searchQuery" class="fm__search" placeholder="Поиск…" spellcheck="false" />
                    </div>

                    <!-- Действия -->
                    <div class="fm__actions">
                        <template v-if="!isPicker">
                            <button class="fm__btn" title="Новая папка" @click="startCreate('folder')"><svg
                                    xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                                    fill="#e3e3e3">
                                    <path
                                        d="M14,16h2V14h2V12H16V10H14v2H12v2h2v2ZM4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4h6l2,2h8q0.83,0 1.41,0.59Q22,7.18 22,8V18q0,0.82-0.59,1.41T20,20H4Zm0-2H20V8H11.18l-2-2H4V18Zm0,0V6V8V18Z" />
                                </svg></button>
                            <button class="fm__btn" title="Загрузить файлы" @click="openFilePicker"><svg
                                    xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                                    fill="#e3e3e3">
                                    <path
                                        d="M11,16V7.85l-2.6,2.6L7,9l5-5l5,5l-1.4,1.45L13,7.85V16H11ZM6,20q-0.82,0-1.41-0.59T4,18V15H6v3H18V15h2v3q0,0.82-0.59,1.41T18,20H6Z" />
                                </svg></button>
                        </template>
                        <button class="fm__btn" :title="viewMode === 'list' ? 'Сетка' : 'Список'"
                            @click="viewMode = viewMode === 'list' ? 'grid' : 'list'">
                            <template v-if="viewMode === 'list'">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                                    fill="#e3e3e3">
                                    <path
                                        d="M5,21q-0.83,0-1.41-0.59T3,19V5Q3,4.17 3.59,3.59T5,3H19q0.83,0 1.41,0.59T21,5V19q0,0.82-0.59,1.41T19,21H5Zm0-2H8.33V15.68H5V19Zm5.33,0h3.35V15.68H10.33V19Zm5.35,0H19V15.68H15.68V19ZM5,13.68H8.33V10.33H5v3.35Zm5.33,0h3.35V10.33H10.33v3.35Zm5.35,0H19V10.33H15.68v3.35ZM5,8.32H8.33V5H5V8.32Zm5.33,0h3.35V5H10.33V8.32Zm5.35,0H19V5H15.68V8.32Z" />
                                </svg>
                            </template>
                            <template v-else><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                                    width="24px" fill="#e3e3e3">
                                    <path
                                        d="M19,15V13H5v2H19Zm0-4V9H5v2H19Zm0-4V5H5V7H19ZM5,21q-0.83,0-1.41-0.59T3,19V5Q3,4.17 3.59,3.59T5,3H19q0.83,0 1.41,0.59T21,5V19q0,0.82-0.59,1.41T19,21H5Zm14-2V17H5v2H19Z" />
                                </svg>
                            </template>
                        </button>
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
                            <p>Папка пуста. Перетащите сюда файлы или нажмите </p>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                                fill="#8a8a8a">
                                <path
                                    d="M11,16V7.85l-2.6,2.6L7,9l5-5l5,5l-1.4,1.45L13,7.85V16H11ZM6,20q-0.82,0-1.41-0.59T4,18V15H6v3H18V15h2v3q0,0.82-0.59,1.41T18,20H6Z" />
                            </svg>
                            <p>.</p>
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
                        <svg xmlns="http://www.w3.org/2000/svg" class="fm__dropzone-icon" viewBox="0 0 24 24"
                            height="24px" width="24px" fill="#4a9eff">
                            <path
                                d="M11,16V7.85l-2.6,2.6L7,9l5-5l5,5l-1.4,1.45L13,7.85V16H11ZM6,20q-0.82,0-1.41-0.59T4,18V15H6v3H18V15h2v3q0,0.82-0.59,1.41T18,20H6Z" />
                        </svg>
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
    display: flex;
    align-items: center;
    gap: 5px;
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
    display: flex;
    align-items: center;
    justify-content: center;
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