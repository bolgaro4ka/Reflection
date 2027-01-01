<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { io } from 'socket.io-client'
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue'
import { getToken } from '@/api/api'

const props = defineProps<{ path?: string; scope?: 'home' | 'system' }>()
const SERVER = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'
const command = ref(''), runner = ref('wine'), status = ref(''), running = ref(false), windows = ref(true)
const screen = ref<HTMLDivElement>(), canvas = ref<HTMLCanvasElement>()
const socket = io(`${SERVER}/stream`, { auth: (send) => send({ token: getToken() }) })
const held = new Map<string, object>()
let audio: AudioContext | undefined, playAt = 0, decoder: VideoDecoder | undefined, needKey = true, time = 0

function start() {
  decoder?.state === 'configured' && decoder.close()
  if (!('VideoDecoder' in window)) return void (status.value = 'Нужен HTTPS (или localhost) и браузер с WebCodecs')
  audio ??= new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
  void audio.resume()
  decoder = new VideoDecoder({
    output: (frame) => {
      const c = canvas.value!
      if (c.width !== frame.displayWidth) { c.width = frame.displayWidth; c.height = frame.displayHeight }
      c.getContext('2d')!.drawImage(frame, 0, 0)
      frame.close()
    },
    error: (e) => (status.value = e.message),
  })
  decoder.configure({ codec: 'vp8', optimizeForLatency: true })
  needKey = true
  status.value = 'Запуск…'
  socket.emit('start', { command: command.value, path: props.path, scope: props.scope, runner: runner.value },
    (r: { ok: boolean; error?: string }) => { running.value = r.ok; status.value = r.ok ? '' : r.error!; if (r.ok) canvas.value!.focus() })
}
// сервер сообщает свою ОС; файл из проводника запускаем сразу
socket.on('info', (info: { windows: boolean }) => {
  windows.value = info.windows
  if (props.path) start()
})
socket.on('connect_error', (e) => (status.value = e.message === 'Invalid namespace'
  ? 'На сервере не подключён StreamGateway (app.module.ts), либо сервер не перезапущен' : e.message))
socket.on('disconnect', () => { running.value = false; status.value = 'Отключено' })
socket.on('log', (t: string) => (status.value = t))
socket.on('video', (data: ArrayBuffer, key: boolean) => {
  if (!decoder || decoder.state !== 'configured' || (needKey && !key)) return
  needKey = decoder.decodeQueueSize > 5
  if (!needKey) decoder.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: (time += 16667), data }))
})
socket.on('audio', (data: ArrayBuffer) => {
  if (!audio || !data.byteLength) return
  const pcm = new Int16Array(data)
  const buffer = audio.createBuffer(2, pcm.length / 2, 48000)
  for (let c = 0; c < 2; c++) {
    const out = buffer.getChannelData(c)
    for (let i = 0; i < out.length; i++) out[i] = pcm[i * 2 + c]! / 32768
  }
  const node = audio.createBufferSource()
  node.buffer = buffer
  node.connect(audio.destination)
  if (playAt < audio.currentTime || playAt > audio.currentTime + 0.12) playAt = audio.currentTime + 0.02
  node.start(playAt)
  playAt += buffer.duration
})

// физический код клавиши браузера -> код evdev
const CODES: Record<string, number> = {}
const row = (from: number, names: string) => names.split(' ').forEach((n, i) => (CODES[n] = from + i))
const keys = (s: string) => s.split('').map((k) => `Key${k}`).join(' ')
row(1, 'Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab')
row(16, `${keys('QWERTYUIOP')} BracketLeft BracketRight Enter ControlLeft ${keys('ASDFGHJKL')} Semicolon Quote Backquote ShiftLeft Backslash`)
row(44, `${keys('ZXCVBNM')} Comma Period Slash ShiftRight NumpadMultiply AltLeft Space CapsLock F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 NumLock ScrollLock`)
row(71, 'Numpad7 Numpad8 Numpad9 NumpadSubtract Numpad4 Numpad5 Numpad6 NumpadAdd Numpad1 Numpad2 Numpad3 Numpad0 NumpadDecimal')
row(87, 'F11 F12'); row(96, 'NumpadEnter ControlRight NumpadDivide'); row(100, 'AltRight')
row(102, 'Home ArrowUp PageUp ArrowLeft ArrowRight End ArrowDown PageDown Insert Delete'); row(125, 'MetaLeft')

const send = (e: object) => { if (running.value) socket.emit('input', e) }
function press(id: string, event: object, down: boolean) {
  down ? held.set(id, event) : held.delete(id)
  send({ ...event, down })
}
function release() { held.forEach((e) => send({ ...e, down: false })); held.clear() }
function key(e: KeyboardEvent, down: boolean) {
  const code = CODES[e.code]
  if (code) { e.preventDefault(); press(e.code, { t: 'key', code }, down) }
}
function move(e: PointerEvent) {
  if (document.pointerLockElement === canvas.value) return send({ t: 'rel', x: Math.round(e.movementX), y: Math.round(e.movementY) })
  const r = canvas.value!.getBoundingClientRect()
  send({ t: 'move', x: Math.round(((e.clientX - r.left) / r.width) * 1280), y: Math.round(((e.clientY - r.top) / r.height) * 720) })
}
function button(e: PointerEvent, down: boolean) {
  if (down) { canvas.value!.focus(); canvas.value!.setPointerCapture(e.pointerId); move(e) }
  if (e.button < 3) press(`mouse${e.button}`, { t: 'button', b: e.button }, down)
}
async function fullscreen() {
  await screen.value!.requestFullscreen()
  await (navigator as any).keyboard?.lock?.() // Esc, Ctrl+W и т.п. уходят в программу
}
onBeforeUnmount(() => { release(); socket.disconnect(); decoder?.close(); void audio?.close() })
</script>

<template>
  <WindowFrame>
    <div class="stream">
      <div class="bar">
        <input v-model="command" :disabled="!!path" :placeholder="path ?? 'Программа: blender, notepad…'" @keydown.enter="start" />
        <select v-if="!windows" v-model="runner" title="Чем запускать .exe на Linux"><option value="wine">Wine</option><option value="umu-run">Proton (umu)</option></select>
        <button :disabled="running" @click="start">Запустить</button>
        <button @click="canvas?.requestPointerLock()" title="Для игр: относительная мышь">Захват мыши</button>
        <button @click="fullscreen">Во весь экран</button>
      </div>
      <div v-if="status" class="status">{{ status }}</div>
      <div ref="screen" class="screen">
        <canvas ref="canvas" width="1280" height="720" tabindex="0"
          @pointermove="move" @pointerdown.prevent="button($event, true)" @pointerup="button($event, false)"
          @wheel.prevent="send({ t: 'wheel', d: Math.sign($event.deltaY) })" @contextmenu.prevent
          @keydown="key($event, true)" @keyup="key($event, false)" @blur="release" />
      </div>
    </div>
  </WindowFrame>
</template>

<style scoped>
.stream { display: flex; flex-direction: column; width: 100%; height: 100%; background: #111; color: #eee; font-size: 13px; }
.bar { display: flex; gap: 6px; padding: 6px; }
input { flex: 1; min-width: 0; }
input, select, button { background: #2a2b2e; color: inherit; border: 0; border-radius: 6px; padding: 6px 10px; }
.status { padding: 4px 8px; color: #fc6; white-space: pre-wrap; max-height: 60px; overflow: auto; }
.screen { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; container-type: size; }
canvas { width: min(100cqw, 100cqh * 16 / 9); aspect-ratio: 16 / 9; outline: 0; }
</style>
