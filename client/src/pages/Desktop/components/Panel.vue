<script setup lang="ts">
import BatteryIndicator from '@/components/BatteryIndicator/BatteryIndicator.vue'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import StartMenu from './Start/StartMenu.vue'
import Taskbar from './Taskbar.vue'
import { useProcessStore } from '@/stores/processes'
import EqualizerPanel from '@/components/Equalizer/EqualizerPanel.vue'

const processes = useProcessStore()

const date = ref(Date.now())
let timer: ReturnType<typeof setInterval>

const formattedDate = computed(() => {
    return new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    })
        .format(date.value)
        .replace(' г.', '')
        .split(',')
})

const isOpenStartMenu = ref(false)
const startBtnRef = ref<HTMLElement | null>(null)
const startMenuWrapperRef = ref<HTMLElement | null>(null)

// 1. Закрытие при клике вне меню
const handleClickOutside = (event: PointerEvent) => {
    if (!isOpenStartMenu.value) return

    const target = event.target as Node
    const isClickOnButton = startBtnRef.value?.contains(target)
    const isClickInsideMenu = startMenuWrapperRef.value?.contains(target)

    if (!isClickOnButton && !isClickInsideMenu) {
        isOpenStartMenu.value = false
    }
}

// 2. Управление с клавиатуры (Escape и Win/Meta)
const handleKeyDown = (event: KeyboardEvent) => {
    // По Escape только закрываем, если открыто
    if (event.key === 'Escape' && isOpenStartMenu.value) {
        event.preventDefault()
        isOpenStartMenu.value = false
        return
    }

    // По клавише Win (Meta) открываем или закрываем меню
    if (event.key === 'Meta' || event.code === 'MetaLeft' || event.code === 'MetaRight') {
        event.preventDefault()
        isOpenStartMenu.value = !isOpenStartMenu.value
    }
}

onMounted(() => {
    timer = setInterval(() => {
        date.value = Date.now()
    }, 1000)

    document.addEventListener('pointerdown', handleClickOutside, true)
    window.addEventListener('keydown', handleKeyDown, true)
})

onUnmounted(() => {
    clearInterval(timer)
    document.removeEventListener('pointerdown', handleClickOutside, true)
    window.removeEventListener('keydown', handleKeyDown, true)
})

</script>

<template>
    <div>
        <div class="panel">
            <div class="left__part">
                <button ref="startBtnRef" @click="isOpenStartMenu = !isOpenStartMenu">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                        fill="#e3e3e3">
                        <path d="M8,19V5l11,7L8,19Zm2-7Zm0,3.35L15.25,12L10,8.65v6.7Z" />
                    </svg>
                </button>
                <Taskbar />
            </div>
            <div class="right__part">
                <EqualizerPanel />
                <BatteryIndicator style="margin-right: 10px;" />
                <div class="datetime">
                    <p class="time">{{ formattedDate[1] }}</p>
                    <p class="date">{{ formattedDate[0] }}</p>
                </div>
                <button>
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                        fill="#e3e3e3">
                        <path
                            d="M4,19V17H6V10Q6,7.93 7.25,6.31T10.5,4.2V3.5q0-0.63 0.44-1.06T12,2t1.06,0.44T13.5,3.5V4.2q2,0.5 3.25,2.11T18,10v7h2v2H4Zm8-7.5ZM12,22q-0.82,0-1.41-0.59T10,20h4q0,0.82-0.59,1.41T12,22ZM8,17h8V10q0-1.65-1.17-2.82T12,6T9.18,7.18T8,10v7Z" />
                    </svg>
                </button>
                <button class="close__all" aria-label="Показать рабочий стол"
                    @click="processes.toggleShowDesktop()"></button>
            </div>
        </div>

        <!-- Оборачиваем StartMenu в div с ref, чтобы гарантированно отследить клики внутри -->
        <div ref="startMenuWrapperRef">
            <Suspense>
                <StartMenu v-show="isOpenStartMenu" @launch="isOpenStartMenu = false" />
            </Suspense>
        </div>
    </div>
</template>


<style lang="scss" scoped>
.panel {
    width: 100vw;
    height: 40px;
    background-color: #222;
    display: flex;
    align-items: center;
    justify-content: space-between;

    .left__part {
        flex: 1;
        min-width: 0;
    }

    .right__part,
    .left__part {
        display: flex;
        align-items: center;
        gap: 10px;
        height: 100%;
    }

    .close__all {
        width: 10px;
        height: 100%;
        border-left: 2px solid #aaa;
    }

    .datetime {
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;

        p {
            color: white;
        }

        .date,
        .time {
            font-size: smaller;
        }
    }


}

button {
    background-color: transparent;
    border: none;
    outline: none;
    display: flex;
    align-items: center;
    justify-content: center;

    svg {
        width: 25px;
        height: 25px;
    }
}
</style>