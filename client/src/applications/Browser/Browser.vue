<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { io } from 'socket.io-client'
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue'
import { getToken } from '@/api/api'

type Tab = { id: number; url: string; title: string }
const props = defineProps<{ path?: string; scope?: 'home' | 'system'; request?: number }>()
type Link = { url: string; title: string }
const SERVER = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'
const load = (k: string): Link[] => JSON.parse(localStorage.getItem(k) ?? '[]')

const mode = ref<'server' | 'direct'>('server')
const server = reactive({ tabs: [] as Tab[], active: 0 })
const direct = reactive({ tabs: [{ id: 1, url: '', title: '', back: [] as string[], fwd: [] as string[], key: 0 }], active: 1, next: 2 })
const tabs = computed<Tab[]>(() => (mode.value === 'server' ? server.tabs : direct.tabs))
const activeId = computed(() => (mode.value === 'server' ? server.active : direct.active))
const tab = computed(() => tabs.value.find((t) => t.id === activeId.value))
const dtab = () => direct.tabs.find((t) => t.id === direct.active)!

const address = ref(''), notice = ref(''), query = ref('')
const panel = ref<'' | 'menu' | 'history' | 'bookmarks' | 'find'>('')
const zoom = ref(1)
const history = ref(load('br-history')), bookmarks = ref(load('br-bookmarks'))
const view = ref<HTMLElement>(), canvas = ref<HTMLCanvasElement>(), bar = ref<HTMLInputElement>()
const closed: string[] = []

const socket = io(`${SERVER}/browser`, { auth: (send) => send({ token: getToken() }) })
const cmd = (type: string, data: object = {}) => socket.emit('cmd', { type, ...data })
const size = () => ({
  width: Math.max(320, Math.round((view.value?.clientWidth ?? 1000) / zoom.value)),
  height: Math.max(200, Math.round((view.value?.clientHeight ?? 600) / zoom.value)),
})

socket.on('connect', () => socket.emit('start', size(), (r: { ok: boolean; error?: string }) => { if (!r.ok) notice.value = r.error!
  else openRequested()
}))
function openRequested() {
  if (!props.path) return
  mode.value = 'server'
  cmd('openFile', { path: props.path, scope: props.scope ?? 'home' })
}
// окно уже открыто, а пользователь открыл ещё один файл (или тот же повторно)
watch(() => props.request, () => { if (socket.connected) openRequested() })
socket.on('connect_error', (e) => (notice.value = e.message))
socket.on('disconnect', () => (notice.value = 'Соединение с сервером потеряно'))
socket.on('notice', (t: string) => (notice.value = t))
socket.on('copy', (t: string) => void navigator.clipboard.writeText(t))
socket.on('tabs', (d) => {
  Object.assign(server, d)
  const t = d.tabs.find((x: Tab) => x.id === d.active)
  if (t?.url.startsWith('http') && !t.url.includes('.webos.invalid')) remember(t)
})
socket.on('frame', (data: string) => {
  const img = new Image()
  img.onload = () => {
    const c = canvas.value
    if (!c) return
    c.width = img.width; c.height = img.height
    c.getContext('2d')!.drawImage(img, 0, 0)
  }
  img.src = 'data:image/jpeg;base64,' + data
})
const picker = ref<boolean | null>(null)
socket.on('filechooser', (multiple: boolean) => (picker.value = multiple))
async function upload(e: Event) {
  const files = [...((e.target as HTMLInputElement).files ?? [])]
  picker.value = null
  if (files.reduce((n, f) => n + f.size, 0) > 50e6) return void (notice.value = 'Можно загрузить не больше 50 МБ')
  notice.value = 'Загрузка файлов…'
  for (const [index, f] of files.entries()) {
    let at = 0
    do {
      const data = await f.slice(at, at + 512_000).arrayBuffer()
      await socket.emitWithAck('upload', { index, name: f.name, mimeType: f.type || 'application/octet-stream', data })
      at += 512_000
    } while (at < f.size)
  }
  await socket.emitWithAck('upload', { done: true })
  notice.value = ''
}

const audio = new AudioContext({ sampleRate: 48000 })
let playAt = 0
socket.on('audio', (data: ArrayBuffer) => {
  if (audio.state !== 'running' || mode.value !== 'server' || !data.byteLength) return
  const pcm = new Int16Array(data)
  const buffer = audio.createBuffer(2, pcm.length / 2, 48000)
  for (let c = 0; c < 2; c++) {
    const out = buffer.getChannelData(c)
    for (let i = 0; i < out.length; i++) out[i] = pcm[i * 2 + c]! / 32768
  }
  const node = audio.createBufferSource()
  node.buffer = buffer
  node.connect(audio.destination)
  if (playAt < audio.currentTime || playAt > audio.currentTime + 0.4) playAt = audio.currentTime + 0.05
  node.start(playAt)
  playAt += buffer.duration
})

function remember(t: Link) {
  history.value = [{ url: t.url, title: t.title || t.url }, ...history.value.filter((h) => h.url !== t.url)].slice(0, 300)
  localStorage.setItem('br-history', JSON.stringify(history.value))
}
function toggleBookmark() {
  const t = tab.value
  if (!t?.url.startsWith('http')) return
  const rest = bookmarks.value.filter((b) => b.url !== t.url)
  bookmarks.value = rest.length < bookmarks.value.length ? rest : [...rest, { url: t.url, title: t.title || t.url }]
  localStorage.setItem('br-bookmarks', JSON.stringify(bookmarks.value))
}
function go(input = address.value) {
  const v = input.trim()
  if (!v) return
  const url = /^https?:\/\//i.test(v) ? v
    : /^[^\s]+\.[^\s]{2,}$/.test(v) ? `https://${v}` : `https://duckduckgo.com/?q=${encodeURIComponent(v)}`
  panel.value = ''; notice.value = ''; bar.value?.blur()
  if (mode.value === 'server') return cmd('go', { url })
  const t = dtab()
  if (t.url) t.back.push(t.url)
  t.fwd = []; t.url = url; t.title = new URL(url).hostname
  address.value = url; remember(t)
}
function nav(type: 'back' | 'forward' | 'reload') {
  if (mode.value === 'server') return cmd(type)
  const t = dtab()
  if (type === 'reload') return t.key++
  const [from, to] = type === 'back' ? [t.back, t.fwd] : [t.fwd, t.back]
  const url = from.pop()
  if (url) { to.push(t.url); t.url = url; address.value = url }
}
function newTab(url = '') {
  if (mode.value === 'server') cmd('new')
  else { direct.tabs.push({ id: direct.next, url: '', title: '', back: [], fwd: [], key: 0 }); direct.active = direct.next++ }
  address.value = ''
  if (url) go(url)
  else setTimeout(() => bar.value?.focus(), 100)
}
function select(id: number) { mode.value === 'server' ? cmd('activate', { id }) : (direct.active = id) }
function closeTab(t: Tab) {
  if (t.url.startsWith('http')) closed.push(t.url)
  if (mode.value === 'server') return cmd('close', { id: t.id })
  if (direct.tabs.length === 1) newTab()
  direct.tabs = direct.tabs.filter((x) => x.id !== t.id)
  if (direct.active === t.id) direct.active = direct.tabs.at(-1)!.id
}
function setZoom(z: number) { zoom.value = Math.min(3, Math.max(0.5, z)); cmd('resize', size()) }

watch(() => [tab.value?.id, tab.value?.url, mode.value], () => (address.value = tab.value?.url === 'about:blank' ? '' : tab.value?.url ?? ''))

let lastMove = 0
function mouse(type: 'move' | 'down' | 'up', e: MouseEvent) {
  if (type === 'move' && Date.now() - lastMove < 40) return
  if (type === 'move') lastMove = Date.now()
  if (type === 'down') { canvas.value!.focus(); void audio.resume(); panel.value = '' }
  const r = canvas.value!.getBoundingClientRect()
  const s = size()
  cmd(type, {
    x: ((e.clientX - r.left) / r.width) * s.width, y: ((e.clientY - r.top) / r.height) * s.height,
    button: (['left', 'middle', 'right'] as const)[e.button] ?? 'left', count: e.detail || 1,
  })
}
function shortcut(e: KeyboardEvent) {
  const mod = e.ctrlKey || e.metaKey
  const k = e.code
  const action =
    mod && k === 'KeyL' ? () => bar.value?.select()
    : mod && k === 'KeyF' ? () => (panel.value = 'find')
    : mod && k === 'KeyH' ? () => (panel.value = 'history')
    : mod && k === 'KeyD' ? toggleBookmark
    : mod && e.shiftKey && k === 'KeyT' ? () => { const u = closed.pop(); if (u) newTab(u) }
    : mod && k === 'KeyT' || e.altKey && k === 'KeyT' ? () => newTab()
    : mod && k === 'KeyW' || e.altKey && k === 'KeyW' ? () => tab.value && closeTab(tab.value)
    : mod && k === 'Equal' ? () => setZoom(zoom.value + 0.1)
    : mod && k === 'Minus' ? () => setZoom(zoom.value - 0.1)
    : mod && k === 'Digit0' ? () => setZoom(1)
    : k === 'F5' || (mod && k === 'KeyR') ? () => nav('reload')
    : e.altKey && k === 'ArrowLeft' ? () => nav('back')
    : e.altKey && k === 'ArrowRight' ? () => nav('forward') : null
  if (action) { e.preventDefault(); e.stopPropagation(); action() }
}
function key(type: 'keydown' | 'keyup', e: KeyboardEvent) {
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.code === 'KeyV') return // придёт событием paste
  e.preventDefault()
  if (mod && e.code === 'KeyC' && type === 'keydown') return cmd('copy')
  if (e.key.length === 1 && !mod) { if (type === 'keydown') cmd('text', { text: e.key }) }
  else cmd(type, { key: e.key })
}
const paste = (e: ClipboardEvent) => cmd('text', { text: e.clipboardData?.getData('text') ?? '' })

let observer: ResizeObserver
onMounted(() => { observer = new ResizeObserver(() => cmd('resize', size())); observer.observe(view.value!) })
onBeforeUnmount(() => { observer.disconnect(); socket.disconnect(); void audio.close() })
</script>

<template>
  <WindowFrame>
    <div class="browser" @keydown.capture="shortcut">
      <div class="tabs">
        <div v-for="t in tabs" :key="t.id" class="tab" :class="{ on: t.id === activeId }" @click="select(t.id)" @auxclick="closeTab(t)">
          <span>{{ t.title || 'Новая вкладка' }}</span>
          <button title="Закрыть вкладку" @click.stop="closeTab(t)">×</button>
        </div>
        <button title="Новая вкладка (Alt+T)" @click="newTab()">+</button>
      </div>
      <div class="toolbar">
        <button title="Назад" @click="nav('back')">←</button>
        <button title="Вперёд" @click="nav('forward')">→</button>
        <button title="Обновить" @click="nav('reload')">⟳</button>
        <button v-if="mode === 'server'" title="Остановить" @click="cmd('stop')">✕</button>
        <button title="Домой" @click="go('https://duckduckgo.com')">⌂</button>
        <form class="omni" @submit.prevent="go()">
          <input ref="bar" v-model="address" list="br-suggest" placeholder="Введите запрос или URL" @focus="bar?.select()" />
          <button type="button" title="В закладки" @click="toggleBookmark">{{ bookmarks.some((b) => b.url === tab?.url) ? '★' : '☆' }}</button>
        </form>
        <datalist id="br-suggest"><option v-for="h in history" :key="h.url" :value="h.url">{{ h.title }}</option></datalist>
        <select v-model="mode" title="Кто загружает сайты"><option value="server">Через сервер</option><option value="direct">Напрямую</option></select>
        <button title="Меню" @click="panel = panel ? '' : 'menu'">⋮</button>
      </div>
      <div v-if="bookmarks.length" class="marks">
        <button v-for="b in bookmarks" :key="b.url" @click="go(b.url)">{{ b.title }}</button>
      </div>
      <div v-if="notice" class="notice" @click="notice = ''">{{ notice }}</div>

      <div v-if="picker !== null" class="notice">
        Сайт просит файл <input type="file" :multiple="picker" @change="upload" />
      </div>

      <div ref="view" class="view">
        <canvas v-show="mode === 'server'" ref="canvas" tabindex="0"
          @mousemove="mouse('move', $event)" @mousedown.prevent="mouse('down', $event)" @mouseup="mouse('up', $event)"
          @wheel.prevent="cmd('wheel', { dx: $event.deltaX, dy: $event.deltaY })" @contextmenu.prevent
          @keydown="key('keydown', $event)" @keyup="key('keyup', $event)" @paste="paste" />
        <template v-for="t in direct.tabs" :key="t.id">
          <iframe v-if="t.url" v-show="mode === 'direct' && t.id === direct.active" :key="t.key" :src="t.url"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads" allowfullscreen />
        </template>

        <aside v-if="panel">
          <template v-if="panel === 'menu'">
            <button @click="newTab(); panel = ''">Новая вкладка</button>
            <button @click="panel = 'history'">История</button>
            <button @click="panel = 'bookmarks'">Закладки</button>
            <template v-if="mode === 'server'">
              <button @click="panel = 'find'">Найти на странице</button>
              <button @click="cmd('pdf'); panel = ''">Сохранить как PDF</button>
              <div>Масштаб <button @click="setZoom(zoom - 0.1)">−</button>{{ Math.round(zoom * 100) }}%<button @click="setZoom(zoom + 0.1)">+</button></div>
            </template>
            <a v-else-if="tab?.url" :href="tab.url" target="_blank" rel="noopener">Открыть в окне вашего браузера</a>
          </template>
          <form v-else-if="panel === 'find'" @submit.prevent="cmd('find', { text: query })">
            <input v-model="query" placeholder="Найти, затем Enter" autofocus />
          </form>
          <template v-else>
            <button v-if="panel === 'history'" @click="history = []; localStorage.removeItem('br-history')">Очистить историю</button>
            <button v-for="l in panel === 'history' ? history : bookmarks" :key="l.url" @click="go(l.url)">{{ l.title }}</button>
          </template>
        </aside>
      </div>
    </div>
  </WindowFrame>
</template>

<style scoped lang="scss">
.browser { display: flex; flex-direction: column; width: 100%; height: 100%; background: #35363a; color: #e8eaed; font: 13px Roboto, 'Segoe UI', sans-serif; }
button, select, a { background: none; border: 0; color: inherit; font: inherit; padding: 5px 9px; border-radius: 16px; cursor: pointer; }
button:hover, select:hover { background: #ffffff1a; }
option { background: #35363a; }
.tabs { display: flex; align-items: center; background: #202124; padding: 6px 8px 0; }
.tab { display: flex; flex: 0 1 220px; min-width: 40px; align-items: center; padding: 4px 4px 4px 12px; border-radius: 10px 10px 0 0; cursor: default;
  span { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  &.on { background: #35363a; } }
.toolbar, .marks { display: flex; align-items: center; gap: 2px; padding: 5px 8px; }
.marks { overflow-x: auto; white-space: nowrap; padding-top: 0; }
.omni { flex: 1; display: flex; background: #202124; border-radius: 18px; padding: 0 4px 0 14px;
  &:focus-within { outline: 2px solid #8ab4f8; } }
input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: inherit; padding: 8px 0; }
.notice { background: #5c4a1f; padding: 6px 12px; }
.view { position: relative; flex: 1; min-height: 0; background: #fff; }
canvas, iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; outline: 0; }
aside { position: absolute; top: 0; right: 8px; width: 280px; max-height: 90%; overflow: auto; display: flex; flex-direction: column; padding: 8px; background: #292a2d; border-radius: 8px; box-shadow: 0 6px 24px #0008;
  button, a { text-align: left; flex-shrink: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } }
</style>
