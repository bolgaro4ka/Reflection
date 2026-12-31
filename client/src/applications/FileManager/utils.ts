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
    folder: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#e3e3e3"><path d="M4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4h6l2,2h8q0.83,0 1.41,0.59Q22,7.18 22,8V18q0,0.82-0.59,1.41T20,20H4Zm0-2H20V8H11.18l-2-2H4V18Zm0,0V6V8V18Z"/></svg>',
    text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#e3e3e3"><path d="M8,18h8V16H8v2Zm0-4h8V12H8v2ZM6,22q-0.82,0-1.41-0.59T4,20V4Q4,3.17 4.59,2.59T6,2h8l6,6V20q0,0.82-0.59,1.41T18,22H6ZM13,9V4H6V20H18V9H13ZM6,4V9V4V9V20V4Z"/></svg>',
    image: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#e3e3e3"><path d="M5,21q-0.83,0-1.41-0.59T3,19V5Q3,4.17 3.59,3.59T5,3H19q0.83,0 1.41,0.59T21,5V19q0,0.82-0.59,1.41T19,21H5Zm0-2H19V5H5V19Zm1-2H18l-3.75-5l-3,4L9,13L6,17ZM5,19V5V19Z"/></svg>',
    audio: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#e3e3e3"><path d="M3.18,19.83Q2,18.65 2,17t1.18-2.83T6,13q0.58,0 1.06,0.14T8,13.55V5L20,3V15q0,1.65-1.18,2.82T16,19t-2.82-1.18T12,15t1.18-2.83T16,11q0.57,0 1.06,0.14T18,11.55V7.43L10,9v8q0,1.65-1.17,2.82T6,21T3.18,19.83Z"/></svg>',
    video: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#e3e3e3"><path d="M11.5,14.5l7-4.5l-7-4.5v9ZM8,18q-0.82,0-1.41-0.59T6,16V4Q6,3.17 6.59,2.59T8,2H20q0.83,0 1.41,0.59T22,4V16q0,0.82-0.59,1.41T20,18H8Zm0-2H20V4H8V16ZM4,22q-0.82,0-1.41-0.59T2,20V6H4V20H18v2H4ZM8,4V16V4Z"/></svg>',
    pdf: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#e3e3e3"><path d="M6,22q-0.82,0-1.41-0.59T4,20V4Q4,3.17 4.59,2.59T6,2H18q0.82,0 1.41,0.59T20,4V20q0,0.82-0.59,1.41T18,22H6Zm0-2H18V4H16v7L13.5,9.5L11,11V4H6V20Zm0,0V4V20Zm5-9l2.5-1.5L16,11L13.5,9.5L11,11Z"/></svg>',
    archive: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#e3e3e3"><path d="M16,12V10h2v2H16Zm0,2H14V12h2v2Zm0,2V14h2v2H16ZM11.18,8l-2-2H4V18H14V16h2v2h4V8H16v2H14V8H11.18ZM4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4h6l2,2h8q0.83,0 1.41,0.59Q22,7.18 22,8V18q0,0.82-0.59,1.41T20,20H4Zm0-2V8V6V18Z"/></svg>',
    other: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#e3e3e3"><path d="M6,22q-0.82,0-1.41-0.59T4,20V4Q4,3.17 4.59,2.59T6,2h8l6,6V20q0,0.82-0.59,1.41T18,22H6ZM13,9V4H6V20H18V9H13ZM6,4V9V4V9V20V4Z"/></svg>',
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
    shortcut?: string
    danger?: boolean
    disabled?: boolean
    divider?: boolean
    action?: () => void
}