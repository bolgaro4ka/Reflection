<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
    /** Функция поиска вперёд; возвращает true, если найдено */
    findNext: (query: string) => boolean
    /** Функция поиска назад */
    findPrevious: (query: string) => boolean
    /** Очистить подсветку */
    clear: () => void
}>()

const emit = defineEmits<{
    (e: 'close'): void
}>()

const query = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const resultText = ref('')

onMounted(() => {
    inputRef.value?.focus()
    inputRef.value?.select()
})

onBeforeUnmount(() => {
    props.clear()
})

watch(query, (value) => {
    if (!value) {
        props.clear()
        resultText.value = ''
        return
    }
    const ok = props.findNext(value)
    resultText.value = ok ? '' : 'не найдено'
})

function findNextClick() {
    if (query.value) {
        const ok = props.findNext(query.value)
        resultText.value = ok ? '' : 'не найдено'
    }
}

function findPrevClick() {
    if (query.value) {
        const ok = props.findPrevious(query.value)
        resultText.value = ok ? '' : 'не найдено'
    }
}

function close() {
    props.clear()
    emit('close')
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
        e.preventDefault()
        close()
    } else if (e.key === 'Enter') {
        e.preventDefault()
        if (e.shiftKey) findPrevClick()
        else findNextClick()
    }
}
</script>

<template>
    <div class="search-overlay" @keydown.stop="onKeydown">
        <input ref="inputRef" v-model="query" type="text" placeholder="Найти…" spellcheck="false" autocomplete="off" />
        <span v-if="resultText" class="result">{{ resultText }}</span>
        <button title="Предыдущее (Shift+Enter)" @click="findPrevClick">↑</button>
        <button title="Следующее (Enter)" @click="findNextClick">↓</button>
        <button title="Закрыть (Esc)" @click="close">✕</button>
    </div>
</template>

<style scoped>
.search-overlay {
    position: absolute;
    top: 8px;
    right: 16px;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px 8px;
    background: #3c3c3c;
    border: 1px solid #555;
    border-radius: 6px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
    font-size: 13px;
}

.search-overlay input {
    width: 220px;
    padding: 4px 8px;
    border: 1px solid #666;
    border-radius: 4px;
    background: #2a2a2a;
    color: #eee;
    font-size: 13px;
    outline: none;
}

.search-overlay input:focus {
    border-color: #729fcf;
}

.search-overlay .result {
    color: #ef2929;
    font-size: 11px;
    white-space: nowrap;
}

.search-overlay button {
    padding: 4px 8px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: #ccc;
    cursor: pointer;
    font-size: 14px;
    line-height: 1;
}

.search-overlay button:hover {
    background: #555;
    color: #fff;
}
</style>