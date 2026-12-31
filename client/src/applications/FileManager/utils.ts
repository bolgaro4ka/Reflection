export type FileKind = 'folder' | 'text' | 'image' | 'audio' | 'video' | 'pdf' | 'archive' | 'other'

const TEXT_EXTS = new Set([
    'txt','md','markdown','json','js','mjs','cjs','ts','tsx','jsx','vue','css','scss','less',
    'html','htm','xml','yaml','yml','toml','log','csv','tsv','py','sh','bash','conf','ini',
    'env','gitignore','gitattributes','dockerfile','makefile','c','h','cpp','hpp','java','go',
    'rs','rb','php','sql',
])
const IMAGE_EXTS = new Set(['png','jpg','jpeg','gif','webp','svg','bmp','ico','tiff','tif'])
const AUDIO_EXTS = new Set(['mp3','wav','ogg','flac','m4a','aac','opus'])
const VIDEO_EXTS = new Set(['mp4','webm','mkv','avi','mov','m4v','ogv'])

export function classify(name: string, isDir: boolean): FileKind {
    if (isDir) return 'folder'
    const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
    if (TEXT_EXTS.has(ext)) return 'text'
    if (IMAGE_EXTS.has(ext)) return 'image'
    if (AUDIO_EXTS.has(ext)) return 'audio'
    if (VIDEO_EXTS.has(ext)) return 'video'
    if (ext === 'pdf') return 'pdf'
    if (['zip','tar','gz','bz2','xz','rar','7z'].includes(ext)) return 'archive'
    return 'other'
}

export const KIND_ICON: Record<FileKind, string> = {
    folder: '📁',
    text: '📝',
    image: '🖼️',
    audio: '🎵',
    video: '🎬',
    pdf: '📕',
    archive: '📦',
    other: '📄',
}

export function formatSize(bytes: number): string {
    if (bytes < 0 || !Number.isFinite(bytes)) return ''
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

export function formatDate(ms: number): string {
    const d = new Date(ms)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export interface MenuItem {
    label: string
    icon?: string
    shortcut?: string
    danger?: boolean
    disabled?: boolean
    divider?: boolean
    action?: () => void
}