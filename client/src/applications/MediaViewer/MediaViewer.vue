<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue'
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue'
import { useProcess } from '@/system/context'
import { files, type Scope } from '@/api/api'
import { classify } from '@/system/fileKind'

const props = defineProps<{
    path: string
    scope?: Scope
}>()

const process = useProcess()

const src = ref<string | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)

const filename = computed(() => props.path.split('/').pop() ?? 'Файл')
const kind = computed(() => classify(filename.value, false))

// Зум/панорамирование изображений
const zoom = ref(1)
const panX = ref(0)
const panY = ref(0)
const dragging = ref(false)
let dragStart = { x: 0, y: 0, panX: 0, panY: 0 }

watchEffect(() => {
    process.setTitle(filename.value)
})

onMounted(async () => {
    try {
        src.value = await files.url(props.path, { scope: props.scope, inline: true })
    } catch (e) {
        error.value = e instanceof Error ? e.message : 'Не удалось получить ссылку на файл'
    } finally {
        loading.value = false
    }
})

function onWheel(e: WheelEvent) {
    if (kind.value !== 'image') return
    e.preventDefault()
    const factor = e.deltaY > 0 ? 0.9 : 1.1
    zoom.value = Math.max(0.1, Math.min(10, zoom.value * factor))
}

function onMouseDown(e: MouseEvent) {
    if (kind.value !== 'image' || e.button !== 0) return
    dragging.value = true
    dragStart = { x: e.clientX, y: e.clientY, panX: panX.value, panY: panY.value }
}

function onMouseMove(e: MouseEvent) {
    if (!dragging.value) return
    panX.value = dragStart.panX + (e.clientX - dragStart.x)
    panY.value = dragStart.panY + (e.clientY - dragStart.y)
}

function onMouseUp() {
    dragging.value = false
}

function resetView() {
    zoom.value = 1
    panX.value = 0
    panY.value = 0
}
</script>

<template>
    <WindowFrame>
        <div class="mv">
            <div v-if="loading" class="mv__state">Загрузка…</div>
            <div v-else-if="error" class="mv__state mv__state--error">{{ error }}</div>

            <template v-else-if="src">
                <!-- Изображение -->
                <div
                    v-if="kind === 'image'"
                    class="mv__image-wrap"
                    @wheel="onWheel"
                    @mousedown="onMouseDown"
                    @mousemove="onMouseMove"
                    @mouseup="onMouseUp"
                    @mouseleave="onMouseUp"
                    @dblclick="resetView"
                >
                    <img
                        :src="src"
                        :alt="filename"
                        class="mv__image"
                        :style="{
                            transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
                            cursor: dragging ? 'grabbing' : 'grab',
                        }"
                        draggable="false"
                    />
                    <div class="mv__zoom-info">
                        {{ Math.round(zoom * 100) }}%
                        <span class="mv__zoom-hint">— двойной клик: сброс</span>
                    </div>
                </div>

                <!-- Аудио -->
                <div v-else-if="kind === 'audio'" class="mv__audio-wrap">
                    <div class="mv__audio-icon">🎵</div>
                    <div class="mv__audio-name">{{ filename }}</div>
                    <audio :src="src" controls autoplay class="mv__audio" />
                </div>

                <!-- Видео -->
                <div v-else-if="kind === 'video'" class="mv__video-wrap">
                    <video :src="src" controls autoplay class="mv__video" />
                </div>

                <!-- Неподдерживаемый тип -->
                <div v-else class="mv__state">
                    Этот тип файла не поддерживается просмотрщиком.
                </div>
            </template>
        </div>
    </WindowFrame>
</template>

<style scoped lang="scss">
.mv {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    background: #111;
    color: #e3e3e3;
    overflow: hidden;
}
.mv__state {
    color: #8a8a8a;
    font-size: 14px;
    &--error { color: #ff8a80; }
}

/* Image */
.mv__image-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    user-select: none;
}
.mv__image {
    max-width: 100%;
    max-height: 100%;
    transition: transform 0.05s;
    will-change: transform;
}
.mv__zoom-info {
    position: absolute;
    left: 12px;
    bottom: 12px;
    padding: 4px 10px;
    background: rgba(0, 0, 0, 0.6);
    border-radius: 4px;
    font-size: 12px;
    color: #ccc;
}
.mv__zoom-hint {
    margin-left: 6px;
    opacity: 0.6;
}

/* Audio */
.mv__audio-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding: 40px;
}
.mv__audio-icon {
    font-size: 72px;
    line-height: 1;
}
.mv__audio-name {
    font-size: 16px;
    font-weight: 500;
    max-width: 400px;
    text-align: center;
    word-break: break-word;
}
.mv__audio {
    width: 400px;
    max-width: 90vw;
}

/* Video */
.mv__video-wrap {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
}
.mv__video {
    max-width: 100%;
    max-height: 100%;
}
</style>