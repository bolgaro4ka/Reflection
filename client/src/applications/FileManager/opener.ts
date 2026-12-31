import { files, type Scope } from '@/api/api'

export type FileOpenHandler = (path: string, scope: Scope, name: string) => Promise<void> | void

let handler: FileOpenHandler | null = null

/** Вызовите один раз при инициализации ОС */
export function setFileOpenHandler(fn: FileOpenHandler) {
    handler = fn
}

export async function openFile(path: string, scope: Scope, name: string) {
    if (handler) return handler(path, scope, name)
    // Фолбэк: скачать файл
    await files.download(path, scope)
}