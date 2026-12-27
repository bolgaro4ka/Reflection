export type Channel = 'common' | 'music' | 'effects'
export type Source = Exclude<Channel, 'common'>
/** Полосы эквалайзера в герцах. Чтобы добавить полосу, достаточно дописать её сюда */
export const BANDS = ['32', '64', '125', '250', '500', '1000', '2000', '3000', '4000', '8000', '16000'] as const
export type Band = (typeof BANDS)[number]

export type SoundLevels = Record<Channel, number>
export type EqualizerLevels = Record<Band, number>

/*
 *  music ──┐
 *          ├─> фильтры эквалайзера ─> common ─> динамики
 *  effects ┘
 */
export function createAudioEngine(soundLevels: SoundLevels, equalizerLevels: EqualizerLevels) {
    let graph: ReturnType<typeof build> | null = null
    // MediaElementSource для одного элемента можно создать только один раз
    const media = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>()

    function build() {
        const context = new AudioContext()
        const common = context.createGain()
        const music = context.createGain()
        const effects = context.createGain()

        const filters = (Object.keys(equalizerLevels) as Band[]).map((band) => {
            const filter = context.createBiquadFilter()
            filter.type = 'peaking'
            filter.frequency.value = Number(band)
            filter.Q.value = 1.4
            return { band, filter }
        })

        const output = filters.reduceRight<AudioNode>((next, { filter }) => {
            filter.connect(next)
            return filter
        }, common)
        music.connect(output)
        effects.connect(output)
        common.connect(context.destination)

        return { context, gains: { common, music, effects }, filters }
    }

    /** Перенести значения из стора в аудиограф */
    function apply() {
        if (!graph) return
        const { context, gains, filters } = graph
        // Плавное изменение, чтобы не было щелчков
        const set = (param: AudioParam, value: number) => param.setTargetAtTime(value, context.currentTime, 0.015)

        // Квадрат даёт равномерную на слух регулировку
        for (const channel of Object.keys(gains) as Channel[]) set(gains[channel].gain, soundLevels[channel] ** 2)
        for (const { band, filter } of filters) set(filter.gain, equalizerLevels[band])
    }

    /** Создаёт граф при первом обращении и будит его, если браузер приостановил звук */
    function ensure() {
        if (!graph) {
            graph = build()
            apply()
            // Автозапуск запрещён до действия пользователя
            const resume = () => void graph!.context.resume()
            window.addEventListener('pointerdown', resume, true)
            window.addEventListener('keydown', resume, true)
        }
        if (graph.context.state === 'suspended') void graph.context.resume()
        return graph
    }

    /** Пустить <audio>/<video> через микшер. Возвращает функцию отключения */
    function connectMedia(element: HTMLMediaElement, source: Source = 'music') {
        const { context, gains } = ensure()
        const node = media.get(element) ?? context.createMediaElementSource(element)
        media.set(element, node)
        node.disconnect()
        node.connect(gains[source])
        return () => node.disconnect()
    }

    /** Синтезированный сигнал: несколько нот подряд. Его можно оборвать через stop() */
    function playNotes(source: Source, notes: number[], duration = 0.12, type: OscillatorType = 'sine') {
        const { context, gains } = ensure()

        const oscillators = notes.map((frequency, i) => {
            const start = context.currentTime + i * duration
            const oscillator = context.createOscillator()
            const envelope = context.createGain()

            oscillator.type = type
            oscillator.frequency.value = frequency
            envelope.gain.setValueAtTime(0, start)
            envelope.gain.linearRampToValueAtTime(0.2, start + 0.01)
            envelope.gain.exponentialRampToValueAtTime(0.001, start + duration)

            oscillator.connect(envelope).connect(gains[source])
            oscillator.start(start)
            oscillator.stop(start + duration)
            return oscillator
        })

        const last = oscillators[oscillators.length - 1]
        const finished = new Promise<void>((resolve) => {
            if (last) last.onended = () => resolve()
            else resolve()
        })

        return { stop: () => oscillators.forEach((o) => o.stop()), finished }
    }

    return { apply, connectMedia, playNotes }
}
