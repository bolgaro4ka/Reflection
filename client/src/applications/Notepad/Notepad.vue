<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue'
import { useProcess } from '@/system/context'

const process = useProcess()
const text = ref('')

watchEffect(() => {
    process.setTitle(text.value ? '● Блокнот' : 'Блокнот')
})
</script>

<template>
    <WindowFrame>
        <textarea v-model="text" class="notepad" placeholder="Начните печатать" spellcheck="false" />
    </WindowFrame>
</template>

<style scoped lang="scss">
.notepad {
    display: block;
    width: 100%;
    height: 100%;
    padding: 12px;
    border: none;
    outline: none;
    resize: none;
    background: transparent;
    color: #e3e3e3;
    font: 14px/1.5 Consolas, monospace;
}
</style>
