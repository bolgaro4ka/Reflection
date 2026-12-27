import { computed, reactive, watch } from 'vue'
import { defineStore } from 'pinia'

import {
    BANDS,
    createAudioEngine,
    type Band,
    type Channel,
    type EqualizerLevels,
    type SoundLevels,
    type Source,
} from '@/system/audio'
import { useProcessStore } from './processes'

const STORAGE_KEY = 'sound-settings'
export const EQ_LIMIT = 12 // дБ

export type TrackStatus = 'loading' | 'playing' | 'paused'

/** Один звуковой поток */
export interface Track {
    id: string
    title: string
    /** В каком канале играет */
    channel: Source
    /** pid окна, запустившего звук; null означает системный звук */
    owner: number | null
    status: TrackStatus
    /** секунды; у синтезированных сигналов всегда 0 */
    currentTime: number
    duration: number
    /** собственная громкость потока 0..1 */
    volume: number
    loop: boolean
}

export interface TrackOptions {
    /** Поток с тем же id заменяется: удобно для «одного плеера на окно» */
    id?: string
    title?: string
    channel?: Source
    owner?: number | null
    loop?: boolean
    volume?: number
}

/** Управление конкретным источником. Не реактивно и наружу не отдаётся */
interface Handle {
    pause?: () => void
    resume?: () => Promise<void>
    seek?: (seconds: number) => void
    setVolume?: (volume: number) => void
    stop: () => void
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** Берём только известные ключи с числами в допустимых пределах */
function restore<T extends Record<string, number>>(target: T, saved: unknown, min: number, max: number) {
    for (const key of Object.keys(target) as (keyof T)[]) {
        const value = (saved as Partial<T> | undefined)?.[key]
        if (Number.isFinite(value)) target[key] = clamp(value as number, min, max) as T[keyof T]
    }
}

export const useSoundStore = defineStore('sound', () => {
    const soundLevels = reactive<SoundLevels>({ common: 0.5, music: 0.5, effects: 0.5 })
    const equalizerLevels = reactive(Object.fromEntries(BANDS.map((band) => [band, 0])) as EqualizerLevels)

    /** Применить сохранённые настройки, например пришедшие с сервера при входе */
    function applySettings(saved: { soundLevels?: unknown; equalizerLevels?: unknown } | null | undefined) {
        restore(soundLevels, saved?.soundLevels, 0, 1)
        restore(equalizerLevels, saved?.equalizerLevels, -EQ_LIMIT, EQ_LIMIT)
    }

    try {
        applySettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'))
    } catch {
        // нет доступа к хранилищу или данные повреждены: остаёмся на значениях по умолчанию
    }

    const engine = createAudioEngine(soundLevels, equalizerLevels)

    watch([soundLevels, equalizerLevels], () => {
        engine.apply()
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ soundLevels, equalizerLevels }))
        } catch {
            // настройки просто не сохранятся
        }
    })

    /* ───────── Уровни ───────── */

    function setLevel(channel: Channel, value: number) {
        soundLevels[channel] = clamp(value, 0, 1)
    }

    function setBand(band: Band, value: number) {
        equalizerLevels[band] = clamp(value, -EQ_LIMIT, EQ_LIMIT)
    }

    function resetEqualizer() {
        for (const band of BANDS) equalizerLevels[band] = 0
    }

    /* ───────── Флаги ───────── */

    const tracks = reactive<Record<string, Track>>({})
    const handles = new Map<string, Handle>()
    let nextId = 1

    const trackList = computed(() => Object.values(tracks))
    const playingTracks = computed(() => trackList.value.filter((t) => t.status === 'playing'))

    /** isPlaying.music, isPlaying.effects, isPlaying.common (играет хоть что-нибудь) */
    const isPlaying = computed<Record<Channel, boolean>>(() => ({
        common: playingTracks.value.length > 0,
        music: playingTracks.value.some((t) => t.channel === 'music'),
        effects: playingTracks.value.some((t) => t.channel === 'effects'),
    }))

    const tracksOf = (owner: number) => trackList.value.filter((t) => t.owner === owner)
    const isOwnerPlaying = (owner: number) => playingTracks.value.some((t) => t.owner === owner)

    /* ───────── Воспроизведение ───────── */

    function register(options: TrackOptions, fallbackTitle: string) {
        const id = options.id ?? `track-${nextId++}`
        stop(id)
        tracks[id] = {
            id,
            title: options.title ?? fallbackTitle,
            channel: options.channel ?? 'music',
            owner: options.owner ?? null,
            status: 'loading',
            currentTime: 0,
            duration: 0,
            volume: clamp(options.volume ?? 1, 0, 1),
            loop: options.loop ?? false,
        }
        return tracks[id]!
    }

    function forget(id: string) {
        handles.delete(id)
        delete tracks[id]
    }

    /** Связывает состояние трека с <audio>/<video>. owned: элемент создан стором */
    function bindElement(track: Track, element: HTMLMediaElement, owned: boolean) {
        const { id } = track
        const listeners = new AbortController()
        const on = (event: string, handler: () => void) =>
            element.addEventListener(event, handler, { signal: listeners.signal })

        const disconnect = engine.connectMedia(element, track.channel)
        element.loop = track.loop
        element.volume = track.volume

        const sync = () => {
            const current = tracks[id]
            if (!current) return
            current.currentTime = element.currentTime
            current.duration = Number.isFinite(element.duration) ? element.duration : 0
            current.status = element.paused
                ? 'paused'
                : element.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ? 'loading' : 'playing'
        }
        for (const event of ['playing', 'pause', 'waiting', 'timeupdate', 'durationchange', 'seeked']) on(event, sync)

        handles.set(id, {
            pause: () => element.pause(),
            resume: () => element.play(),
            seek: (seconds) => (element.currentTime = Math.max(0, seconds)),
            setVolume: (volume) => (element.volume = volume),
            stop() {
                listeners.abort()
                element.pause()
                if (owned) {
                    // прекращаем скачивание файла
                    element.removeAttribute('src')
                    element.load()
                    disconnect()
                } else {
                    element.currentTime = 0
                }
            },
        })

        if (owned) {
            on('ended', () => stop(id))
            on('error', () => stop(id))
        } else {
            on('ended', sync)
            sync()
        }
    }

    /** Запустить файл или ссылку. Возвращает id потока */
    async function play(src: string, options: TrackOptions = {}) {
        const track = register(options, decodeURIComponent(src.split('?')[0]!.split('/').pop() ?? src))
        const element = new Audio()
        // без этого звук с другого домена будет тишиной; задаётся до src
        element.crossOrigin = 'anonymous'
        element.src = src
        bindElement(track, element, true)
        const handle = handles.get(track.id)

        try {
            await element.play()
        } catch (error) {
            const name = (error as DOMException).name
            if (name === 'AbortError') return track.id // остановили или поставили на паузу во время загрузки
            // автозапуск запрещён браузером: поток остаётся на паузе, его можно продолжить по клику
            if (name === 'NotAllowedError') tracks[track.id]!.status = 'paused'
            else {
                if (handles.get(track.id) === handle) stop(track.id)
                throw error
            }
        }
        return track.id
    }

    /** Подключить свой <audio>/<video>. Возвращает функцию отключения (вызвать в onUnmounted) */
    function connectMedia(element: HTMLMediaElement, options: TrackOptions = {}) {
        const track = register({ ...options, loop: options.loop ?? element.loop }, 'Медиа')
        bindElement(track, element, false)
        const handle = handles.get(track.id)
        return () => {
            if (handles.get(track.id) === handle) stop(track.id)
        }
    }

    /** Короткий синтезированный сигнал. Пауза для него не поддерживается */
    function playNotes(
        notes: number[],
        { duration, type, ...options }: TrackOptions & { duration?: number; type?: OscillatorType } = {},
    ) {
        const track = register({ channel: 'effects', ...options }, 'Сигнал')
        const tone = engine.playNotes(track.channel, notes, duration, type)
        const handle: Handle = { stop: tone.stop }
        handles.set(track.id, handle)
        track.status = 'playing'
        void tone.finished.then(() => {
            if (handles.get(track.id) === handle) forget(track.id)
        })
        return track.id
    }

    function pause(id: string) {
        handles.get(id)?.pause?.()
    }

    async function resume(id: string) {
        await handles.get(id)?.resume?.()
    }

    async function toggle(id: string) {
        if (tracks[id]?.status === 'paused') await resume(id)
        else pause(id)
    }

    function seek(id: string, seconds: number) {
        handles.get(id)?.seek?.(seconds)
    }

    function setTrackVolume(id: string, value: number) {
        const track = tracks[id]
        if (!track) return
        track.volume = clamp(value, 0, 1)
        handles.get(id)?.setVolume?.(track.volume)
    }

    /** Остановить и убрать поток */
    function stop(id: string) {
        const handle = handles.get(id)
        forget(id)
        handle?.stop()
    }

    function stopWhere(filter: (track: Track) => boolean) {
        Object.values(tracks).filter(filter).forEach((t) => stop(t.id))
    }

    const stopChannel = (channel: Channel) => stopWhere((t) => channel === 'common' || t.channel === channel)
    const stopByOwner = (owner: number) => stopWhere((t) => t.owner === owner)
    const stopAll = () => stopWhere(() => true)
    const pauseAll = () => Object.keys(tracks).forEach(pause)

    /** Проверочный звук для канала. Общая громкость проверяется «музыкой» */
    function playTest(channel: Channel) {
        if (channel === 'effects') {
            return playNotes([880, 1320], { id: 'test-effects', duration: 0.09 })
        }
        // у пилы много гармоник, поэтому на ней слышен эквалайзер
        return playNotes([262, 330, 392, 523, 392, 523], {
            id: 'test-music',
            channel: 'music',
            duration: 0.2,
            type: 'sawtooth',
        })
    }

    // закрытое окно не должно продолжать играть
    const processStore = useProcessStore()
    watch(
        () => processStore.processes.map((p) => p.pid),
        (pids) => stopWhere((t) => t.owner !== null && !pids.includes(t.owner)),
    )

    return {
        soundLevels,
        equalizerLevels,
        applySettings,
        setLevel,
        setBand,
        resetEqualizer,
        tracks,
        trackList,
        playingTracks,
        isPlaying,
        tracksOf,
        isOwnerPlaying,
        play,
        connectMedia,
        playNotes,
        playTest,
        pause,
        resume,
        toggle,
        seek,
        setTrackVolume,
        stop,
        stopChannel,
        stopByOwner,
        stopAll,
        pauseAll,
    }
})
