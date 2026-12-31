export type FileKind = 'folder' | 'text' | 'image' | 'audio' | 'video' | 'pdf' | 'archive' | 'other'

const TEXT_EXTS = new Set([
    'txt','md','markdown','json','js','mjs','cjs','ts','tsx','jsx','vue','css','scss','less',
    'html','htm','xml','yaml','yml','toml','log','csv','tsv','py','sh','bash','conf','ini',
    'env','gitignore','gitattributes','makefile','c','h','cpp','hpp','java','go','rs','rb',
    'php','sql',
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
    folder: '📁', text: '📝', image: '🖼️', audio: '🎵',
    video: '🎬', pdf: '📕', archive: '📦', other: '📄',
}