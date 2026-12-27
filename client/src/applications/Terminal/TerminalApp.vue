<script setup lang="ts">
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue'
import TerminalView from './TerminalView.vue'
import { useProcessStore } from '@/stores/processes'

const store = useProcessStore()

function onNewTab() {
    store.openTerminal()      // ваша логика открытия нового окна/вкладки
}

function onCloseTab() {
    store.closeCurrentWindow()
}
</script>

<template>
    <WindowFrame>
        <TerminalView @new-tab="onNewTab" @close-tab="onCloseTab" />
    </WindowFrame>
</template>

<style scoped>
/* WindowFrame должен дать контейнеру высоту; если нет — задайте */
:deep(.window-frame__content) {
    height: 100%;
}
</style>