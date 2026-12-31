<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import DialogHost from './components/common/Dialog/DialogHost.vue'

const isFullscreen = ref(false)

// Клавиши для системного перехвата (работает только в Fullscreen в Chrome/Edge)
const lockedKeys = [
    'MetaLeft',
    'MetaRight',
    'Escape',
    'F1',
    'F2',
    'F3',
    'F4',
    'F5',
    'F6',
    'F7',
    'F8',
    'F9',
    'F10',
    'F11',
    'F12',
    'Tab',
    'KeyW',
    'KeyR',
    'KeyN',
    'KeyT'
]

// 1. Включение Fullscreen + Keyboard Lock
const enterOSMode = async () => {
    try {
        if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen()
        }
        // Проверяем поддержку Keyboard Lock API (Chromium-браузеры)
        if ('keyboard' in navigator && 'lock' in (navigator as any).keyboard) {
            await (navigator as any).keyboard.lock(lockedKeys)
        }
    } catch (err) {
        console.warn('Не удалось включить полноэкранный режим или захват клавиш:', err)
    }
}

// 2. Перехват клавиш на уровне страницы
const handleKeyDown = (e: KeyboardEvent) => {
    // Перехват клавиши "Пуск" (Meta) — можно открыть ваше меню "Пуск"
    if (e.key === 'Meta' || e.code === 'MetaLeft' || e.code === 'MetaRight') {
        e.preventDefault()
        console.log('Нажата клавиша Пуск — открываем меню ОС')
        // Здесь вызовите открытие вашего меню Пуск
        return
    }

    if (e.key === 'F11') {
        e.preventDefault()
        if (!document.fullscreenElement) {
            enterOSMode()
        }
        return
    }

    // Блокируем F5, F11, F12 и прочие функциональные клавиши
    if (['F5', 'F11'].includes(e.key)) {
        e.preventDefault()
    }

    // Блокируем Ctrl/Cmd + R, W, T, N
    if ((e.ctrlKey || e.metaKey) && ['r', 'w', 't', 'n'].includes(e.key.toLowerCase())) {
        e.preventDefault()
    }

    // Перехват Alt + Tab или Alt + F4 (насколько позволяет браузер)
    if (e.altKey && (e.key === 'Tab' || e.key === 'F4')) {
        e.preventDefault()
    }
}

// 3. Отслеживание выхода из Fullscreen (например, если пользователь зажал Esc)
const handleFullscreenChange = () => {
    isFullscreen.value = Boolean(document.fullscreenElement)
    if (!isFullscreen.value && 'keyboard' in navigator && 'unlock' in (navigator as any).keyboard) {
        (navigator as any).keyboard.unlock()
    }
}

// 4. Страховка от закрытия вкладки / Alt+F4
const handleBeforeUnload = (e: BeforeUnloadEvent) => {
    e.preventDefault()
    e.returnValue = ''
}



onMounted(() => {
    window.addEventListener('keydown', handleKeyDown, { capture: true })
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    window.addEventListener('beforeunload', handleBeforeUnload)
})

onUnmounted(() => {
    window.removeEventListener('keydown', handleKeyDown, { capture: true })
    document.removeEventListener('fullscreenchange', handleFullscreenChange)
    window.removeEventListener('beforeunload', handleBeforeUnload)
})


</script>

<template>
    
    <RouterView />
    <DialogHost />

</template>

<style scoped>
.os-root {
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    user-select: none;
    /* Чтобы текст интерфейса не выделялся как на обычном сайте */
}

.fullscreen-banner {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 9999;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 12px;
    padding: 8px 16px;
    background: rgba(20, 20, 20, 0.9);
    color: #fff;
    font-size: 14px;
}
</style>
