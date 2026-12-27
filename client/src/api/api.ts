/**
 * Клиент сервера web-ОС. Положите в src/api/api.ts
 * Нужен пакет: npm i socket.io-client
 */
import { io, type Socket } from 'socket.io-client'

const SERVER = (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? 'http://localhost:3000'
const TOKEN_KEY = 'webos-token'

/* ───────── Типы ───────── */

export type Role = 'admin' | 'user'
/** system: вся файловая система сервера (только admin) */
export type Scope = 'home' | 'system'

export interface User {
    id: number
    username: string
    role: Role
    createdAt: string
}

export interface Settings {
    version: number
    theme: string
    wallpaper: string | null
    sound: {
        soundLevels: Record<'common' | 'music' | 'effects', number>
        equalizerLevels: Record<'1000' | '2000' | '4000' | '8000', number>
    }
    taskbar: { pinned: string[] }
}

export interface Session {
    user: User
    settings: Settings
}

export interface FileInfo {
    name: string
    type: 'file' | 'directory'
    isSymlink: boolean
    size: number
    /** миллисекунды */
    mtime: number
    /** права, например "755" */
    mode: string
}

export interface TextFile {
    content: string
    size: number
    mtime: number
}

export interface TrashItem {
    id: string
    name: string
    originalPath: string
    deletedAt: number
}

export class ApiError extends Error {
    constructor(
        readonly status: number,
        message: string,
        /** EEXIST, ENOENT, ECONFLICT, EBINARY и т.д. */
        readonly code?: string,
    ) {
        super(message)
        this.name = 'ApiError'
    }
}

/* ───────── Токен и запросы ───────── */

let unauthorizedHandler: () => void = () => {}

/** Вызывается, когда сессия истекла: например, чтобы открыть экран блокировки */
export function onUnauthorized(handler: () => void) {
    unauthorizedHandler = handler
}

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const isLoggedIn = () => !!getToken()

function clearSession() {
    localStorage.removeItem(TOKEN_KEY)
    terminal.disconnect()
}

function sessionExpired() {
    clearSession()
    unauthorizedHandler()
}

const authHeader = (): Record<string, string> => {
    const token = getToken()
    return token ? { Authorization: `Bearer ${token}` } : {}
}

type Query = Record<string, string | boolean | undefined>

function url(path: string, query: Query = {}) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) params.set(key, String(value))
    }
    const search = params.toString()
    return `${SERVER}/api${path}${search ? `?${search}` : ''}`
}

function toError(status: number, text: string) {
    try {
        const body = JSON.parse(text) as { message?: string | string[]; code?: string }
        const message = Array.isArray(body.message) ? body.message.join('. ') : body.message
        return new ApiError(status, message ?? `Ошибка ${status}`, body.code)
    } catch {
        return new ApiError(status, `Ошибка ${status}`)
    }
}

async function request<T = void>(method: string, path: string, options: { query?: Query; body?: unknown } = {}) {
    const hasBody = options.body !== undefined
    const response = await fetch(url(path, options.query), {
        method,
        headers: { ...authHeader(), ...(hasBody ? { 'Content-Type': 'application/json' } : {}) },
        body: hasBody ? JSON.stringify(options.body) : undefined,
    })
    const text = await response.text()

    if (!response.ok) {
        // 401 при входе означает неверный пароль, а не истёкшую сессию
        if (response.status === 401 && path !== '/auth/login') sessionExpired()
        throw toError(response.status, text)
    }
    return (text ? JSON.parse(text) : undefined) as T
}

/* ───────── Вход ───────── */

export const auth = {
    async login(username: string, password: string): Promise<Session> {
        const { token, ...session } = await request<Session & { token: string }>('POST', '/auth/login', {
            body: { username, password },
        })
        localStorage.setItem(TOKEN_KEY, token)
        return session
    },

    /** Восстановить сессию после перезагрузки страницы */
    me: () => request<Session>('GET', '/auth/me'),

    /** Выйти только в этом браузере: серверные терминалы продолжат жить */
    lock: () => clearSession(),

    /** Выйти на всех устройствах и закрыть все терминалы */
    async logout() {
        try {
            await request('POST', '/auth/logout')
        } finally {
            clearSession()
        }
    },

    /** После смены пароля нужно войти заново */
    async changePassword(password: string) {
        await request('PATCH', '/auth/password', { body: { password } })
        clearSession()
    },
}

/* ───────── Пользователи (только admin) ───────── */

export const users = {
    list: () => request<User[]>('GET', '/users'),
    create: (username: string, password: string, role: Role = 'user') =>
        request<User>('POST', '/users', { body: { username, password, role } }),
    setPassword: (id: number, password: string) => request('PATCH', `/users/${id}/password`, { body: { password } }),
    remove: (id: number) => request('DELETE', `/users/${id}`),
}

/* ───────── Настройки ───────── */

export const settings = {
    get: () => request<Settings>('GET', '/settings'),
    /** Заменяет файл настроек целиком */
    save: (value: Settings) => request<Settings>('PUT', '/settings', { body: value }),
}

/* ───────── Файлы ───────── */

/** joinPath('/docs', 'a.txt') -> '/docs/a.txt' */
export const joinPath = (...parts: string[]) => '/' + parts.join('/').split('/').filter(Boolean).join('/')

export interface UploadOptions {
    scope?: Scope
    overwrite?: boolean
    /** от 0 до 1 */
    onProgress?: (part: number) => void
    signal?: AbortSignal
}

/** Ссылка живёт 1 час. inline: показать в браузере (картинки, аудио, видео, pdf) */
async function fileUrl(path: string, { scope, inline = true }: { scope?: Scope; inline?: boolean } = {}) {
    const ticket = await request<{ url: string }>('POST', '/files/ticket', { body: { path, scope } })
    return `${SERVER}${ticket.url}${inline ? '&inline=1' : ''}`
}

export const files = {
    list: (path = '/', scope?: Scope) => request<FileInfo[]>('GET', '/files', { query: { path, scope } }),
    stat: (path: string, scope?: Scope) => request<FileInfo>('GET', '/files/stat', { query: { path, scope } }),

    createFolder: (path: string, scope?: Scope) => request('POST', '/files/folder', { body: { path, scope } }),
    createFile: (path: string, scope?: Scope) => request('POST', '/files/file', { body: { path, scope } }),

    read: (path: string, scope?: Scope) => request<TextFile>('GET', '/files/content', { query: { path, scope } }),
    /** Передайте mtime из read, чтобы не затереть чужие изменения (иначе ошибка ECONFLICT) */
    write: (path: string, content: string, expectedMtime?: number, scope?: Scope) =>
        request<{ mtime: number }>('PUT', '/files/content', { body: { path, content, expectedMtime, scope } }),

    /** Переименование и перемещение */
    move: (path: string, to: string, scope?: Scope) =>
        request('PATCH', '/files/rename', { body: { path, to, scope } }),
    copy: (path: string, to: string, scope?: Scope) => request('POST', '/files/copy', { body: { path, to, scope } }),

    /** В корзину; permanent: удалить насовсем */
    remove: (path: string, { permanent = false, scope }: { permanent?: boolean; scope?: Scope } = {}) =>
        request('DELETE', '/files', { query: { path, scope, permanent } }),

    /** XMLHttpRequest вместо fetch ради прогресса загрузки */
    upload(folder: string, file: File, { scope, overwrite, onProgress, signal }: UploadOptions = {}) {
        return new Promise<void>((resolve, reject) => {
            const aborted = () => new DOMException('Загрузка отменена', 'AbortError')
            if (signal?.aborted) return reject(aborted())

            const xhr = new XMLHttpRequest()
            xhr.open('PUT', url('/files/upload', { path: joinPath(folder, file.name), scope, overwrite }))
            for (const [name, value] of Object.entries(authHeader())) xhr.setRequestHeader(name, value)
            xhr.setRequestHeader('Content-Type', 'application/octet-stream')

            const abort = () => xhr.abort()
            signal?.addEventListener('abort', abort)
            xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) return resolve()
                if (xhr.status === 401) sessionExpired()
                reject(toError(xhr.status, xhr.responseText))
            }
            xhr.onerror = () => reject(new ApiError(0, 'Нет связи с сервером'))
            xhr.onabort = () => reject(aborted())
            xhr.onloadend = () => signal?.removeEventListener('abort', abort)
            xhr.send(file)
        })
    },

    url: fileUrl,

    /** Открывает диалог сохранения в браузере */
    async download(path: string, scope?: Scope) {
        const link = document.createElement('a')
        link.href = await fileUrl(path, { scope, inline: false })
        link.download = ''
        link.click()
    },
}

/* ───────── Корзина ───────── */

export const trash = {
    list: () => request<TrashItem[]>('GET', '/trash'),
    restore: (id: string) => request('POST', `/trash/${encodeURIComponent(id)}/restore`),
    remove: (id: string) => request('DELETE', `/trash/${encodeURIComponent(id)}`),
    empty: () => request('DELETE', '/trash'),
}

/* ───────── Терминал ───────── */

type DataListener = (data: string, done: () => void) => void

export class TerminalSession {
  private term: Terminal | null = null
  private queue: string[] = []

  constructor(
    public readonly id: string,
    private readonly socket: Socket
  ) {}

  /**
   * Привязать xterm. После этого receive/restore пишут прямо в него,
   * а всё, что пришло до привязки, выливается из очереди.
   */
  bind(term: Terminal) {
    this.term = term
    for (const chunk of this.queue) {
      term.write(chunk)
    }
    this.queue = []
  }

  /** Пришёл вывод от сервера (вызывается из TerminalClient) */
  receive(data: string, done: () => void) {
    if (this.term) {
      // write() принимает callback — вызовем его после рендера
      this.term.write(data, done)
    } else {
      this.queue.push(data)
      done() // сразу подтверждаем — сервер не должен ждать
    }
  }

  /** Восстановление истории (вызывается из TerminalClient.attach) */
  restore(history: string) {
    if (this.term) {
      this.term.write(history)
    } else {
      this.queue.unshift(history)
    }
  }

  /** Процесс завершился (вызывается из TerminalClient) */
  exit(code: number) {
    if (this.term) {
      const msg =
        code === 0
          ? '\r\n\x1b[33m[процесс завершён]\x1b[0m\r\n'
          : `\r\n\x1b[31m[процесс завершён с кодом ${code}]\x1b[0m\r\n`
      this.term.write(msg)
    }
  }

  /** Ввод пользователя → PTY */
  send(data: string) {
    this.socket.emit('input', { id: this.id, data })
  }

  /** Изменение размера PTY */
  resize(cols: number, rows: number) {
    this.socket.emit('resize', { id: this.id, cols, rows })
  }
}

type Ack<T> = ({ ok: true } & T) | { ok: false; error: string }

class TerminalClient {
    private socket: Socket | null = null
    private readonly sessions = new Map<string, TerminalSession>()

    private connection() {
        if (this.socket) {
            if (!this.socket.active) this.socket.connect()
            return this.socket
        }

        const socket = io(`${SERVER}/terminal`, { auth: (send) => send({ token: getToken() }) })
        this.socket = socket

        socket.on('output', ({ id, data }: { id: string; data: string }) => {
            const done = () => void socket.emit('ack', { id, chars: data.length })
            // session() создаст сессию, если вывод обогнал ответ на create
            this.session(id).receive(data, done)
        })
        socket.on('exit', ({ id, exitCode }: { id: string; exitCode: number }) => {
            this.session(id).exit(exitCode)
            this.sessions.delete(id)
        })
        // сервер сам разрывает связь, только когда токен недействителен
        socket.on('disconnect', (reason) => {
            if (reason === 'io server disconnect') sessionExpired()
        })
        socket.on('connect_error', (error) => {
            if (error.message === 'Требуется вход') sessionExpired()
        })
        socket.io.on('reconnect', () => {
            // ждём, пока восстановится само пространство /terminal
            socket.once('connect', () => {
                for (const id of this.sessions.keys()) {
                    void this.attach(id).catch(() => {
                        this.sessions.get(id)?.exit(-1)
                        this.sessions.delete(id)
                    })
                }
            })
        })
        return socket
    }

    private async call<T = object>(event: string, body: object = {}) {
        const response = (await this.connection().timeout(10_000).emitWithAck(event, body)) as Ack<T>
        if (!response.ok) throw new ApiError(0, response.error)
        return response
    }

    private session(id: string) {
        let session = this.sessions.get(id)
        if (!session) {
            session = new TerminalSession(id, this.connection())
            this.sessions.set(id, session)
        }
        return session
    }

    /** Открыть новый терминал */
    async create(options: { cols?: number; rows?: number; cwd?: string } = {}) {
        const { id } = await this.call<{ id: string }>('create', options)
        return this.session(id)
    }

    /** Живые сессии на сервере */
    async list() {
        return (await this.call<{ sessions: { id: string }[] }>('list')).sessions
    }

    /** Подключиться к существующей сессии, например после перезагрузки страницы */
    async attach(id: string) {
        const { history } = await this.call<{ history: string }>('attach', { id })
        const session = this.session(id)
        session.restore(history)
        return session
    }

    disconnect() {
        this.socket?.disconnect()
        this.socket = null
        this.sessions.clear()
    }
}

export const terminal = new TerminalClient()

// src/api/api.ts — фрагмент, касающийся TerminalSession
import type { Terminal } from '@xterm/xterm'