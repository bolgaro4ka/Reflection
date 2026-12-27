<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'

// Пропс для включения/выключения отображения процентов
interface Props {
    showPercentage?: boolean
}

const props = withDefaults(defineProps<Props>(), {
    showPercentage: false
})

// Типизация для Battery Status API
interface BatteryManager extends EventTarget {
    charging: boolean
    level: number
    addEventListener(type: 'chargingchange' | 'levelchange', listener: () => void): void
    removeEventListener(type: 'chargingchange' | 'levelchange', listener: () => void): void
}

const level = ref<number>(100)
const isCharging = ref<boolean>(false)
let batteryRef: BatteryManager | null = null

const updateBatteryInfo = () => {
    if (!batteryRef) return
    level.value = Math.round(batteryRef.level * 100)
    isCharging.value = batteryRef.charging
}

// Выбираем одну из 6 иконок в зависимости от состояния
const batteryState = computed<'charging' | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8'>(() => {
    if (isCharging.value) return 'charging'
    if (level.value <= 5) return '0'
    if (level.value <= 12.5) return '1'
    if (level.value <= 25) return '2'
    if (level.value <= 37.5) return '3'
    if (level.value <= 50) return '4'
    if (level.value <= 62.5) return '5'
    if (level.value <= 75) return '6'
    if (level.value <= 87.5) return '7'
    if (level.value <= 100) return '8'
    return '8'
})

onMounted(async () => {
    if ('getBattery' in navigator) {
        try {
            batteryRef = await (navigator as any).getBattery()
            updateBatteryInfo()
            batteryRef?.addEventListener('levelchange', updateBatteryInfo)
            batteryRef?.addEventListener('chargingchange', updateBatteryInfo)
        } catch (e) {
            console.warn('Battery API недоступен:', e)
        }
    }
})

onUnmounted(() => {
    if (batteryRef) {
        batteryRef.removeEventListener('levelchange', updateBatteryInfo)
        batteryRef.removeEventListener('chargingchange', updateBatteryInfo)
    }
})
</script>

<template>
    <div class="battery-widget" :title="`Заряд: ${level}%${isCharging ? ' (заряжается)' : ''}`">
        <div class="battery-widget__icon" :class="`is-${batteryState}`">
            <!-- 1. Зарядка (молния) -->
            <svg v-if="batteryState === 'charging'" viewBox="0 0 24 24" fill="none">
                <rect x="2" y="6" width="18" height="12" rx="2" stroke="#e3e3e3" stroke-width="2" />
                <path d="M22 10V14" stroke="#e3e3e3" stroke-width="2" stroke-linecap="round" />
                <path d="M12 8L9 12H13L10 16" stroke="#e3e3e3" stroke-width="1.8" stroke-linecap="round"
                    stroke-linejoin="round" />
            </svg>


            <svg v-else-if="batteryState === '1'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                width="24px" fill="#e3e3e3">
                <path
                    d="M4,18q-1.25,0-2.13-0.88T1,15V9Q1,7.75 1.88,6.88T4,6H17.5q1.25,0 2.13,0.88T20.5,9v6q0,1.25-0.88,2.13T17.5,18H4Zm0-2H17.5q0.43,0 0.71-0.29T18.5,15V9q0-0.43-0.29-0.71T17.5,8H4Q3.58,8 3.29,8.29T3,9v6q0,0.42 0.29,0.71T4,16Zm17.5-1.5v-5H22q0.43,0 0.71,0.29T23,10.5v3q0,0.42-0.29,0.71T22,14.5H21.5ZM3,16q0,0 0-0.29T3,15V9Q3,8.57 3,8.29T3,8T3,8.29T3,9v6q0,0.42 0,0.71T3,16Z" />
            </svg>
            <svg v-else-if="batteryState === '2'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                width="24px" fill="#e3e3e3">
                <path
                    d="M4,18q-1.25,0-2.13-0.88T1,15V9Q1,7.75 1.88,6.88T4,6H17.5q1.25,0 2.13,0.88T20.5,9v6q0,1.25-0.88,2.13T17.5,18H4Zm0-2H17.5q0.43,0 0.71-0.29T18.5,15V9q0-0.43-0.29-0.71T17.5,8H4Q3.58,8 3.29,8.29T3,9v6q0,0.42 0.29,0.71T4,16Zm17.5-1.5v-5H22q0.43,0 0.71,0.29T23,10.5v3q0,0.42-0.29,0.71T22,14.5H21.5ZM4,15V9H6v6H4Z" />
            </svg>

            <svg v-else-if="batteryState === '3'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                width="24px" fill="#e3e3e3">
                <path
                    d="M4,18q-1.25,0-2.13-0.88T1,15V9Q1,7.75 1.88,6.88T4,6H17.5q1.25,0 2.13,0.88T20.5,9v6q0,1.25-0.88,2.13T17.5,18H4Zm4-2h9.5q0.43,0 0.71-0.29T18.5,15V9q0-0.43-0.29-0.71T17.5,8H8v8Zm13.5-1.5v-5H22q0.43,0 0.71,0.29T23,10.5v3q0,0.42-0.29,0.71T22,14.5H21.5Z" />
            </svg>
            <svg v-else-if="batteryState === '4'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                width="24px" fill="#e3e3e3">
                <path
                    d="M4,18q-1.25,0-2.13-0.88T1,15V9Q1,7.75 1.88,6.88T4,6H17.5q1.25,0 2.13,0.88T20.5,9v6q0,1.25-0.88,2.13T17.5,18H4Zm6-2h7.5q0.43,0 0.71-0.29T18.5,15V9q0-0.43-0.29-0.71T17.5,8H10v8Zm11.5-1.5v-5H22q0.43,0 0.71,0.29T23,10.5v3q0,0.42-0.29,0.71T22,14.5H21.5Z" />
            </svg>
            <svg v-else-if="batteryState === '5'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                width="24px" fill="#e3e3e3">
                <path
                    d="M4,18q-1.25,0-2.13-0.88T1,15V9Q1,7.75 1.88,6.88T4,6H17.5q1.25,0 2.13,0.88T20.5,9v6q0,1.25-0.88,2.13T17.5,18H4Zm8-2h5.5q0.43,0 0.71-0.29T18.5,15V9q0-0.43-0.29-0.71T17.5,8H12v8Zm9.5-1.5v-5H22q0.43,0 0.71,0.29T23,10.5v3q0,0.42-0.29,0.71T22,14.5H21.5Z" />
            </svg>
            <svg v-else-if="batteryState === '6'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                width="24px" fill="#e3e3e3">
                <path
                    d="M4,18q-1.25,0-2.13-0.88T1,15V9Q1,7.75 1.88,6.88T4,6H17.5q1.25,0 2.13,0.88T20.5,9v6q0,1.25-0.88,2.13T17.5,18H4Zm10-2h3.5q0.43,0 0.71-0.29T18.5,15V9q0-0.43-0.29-0.71T17.5,8H14v8Zm7.5-1.5v-5H22q0.43,0 0.71,0.29T23,10.5v3q0,0.42-0.29,0.71T22,14.5H21.5Z" />
            </svg>
            <svg v-else-if="batteryState === '7'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                width="24px" fill="#e3e3e3">
                <path
                    d="M4,18q-1.25,0-2.13-0.88T1,15V9Q1,7.75 1.88,6.88T4,6H17.5q1.25,0 2.13,0.88T20.5,9v6q0,1.25-0.88,2.13T17.5,18H4Zm12-2h1.5q0.43,0 0.71-0.29T18.5,15V9q0-0.43-0.29-0.71T17.5,8H16v8Zm5.5-1.5v-5H22q0.43,0 0.71,0.29T23,10.5v3q0,0.42-0.29,0.71T22,14.5H21.5Z" />
            </svg>
            <svg v-else-if="batteryState === '8'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px"
                width="24px" fill="#e3e3e3">
                <path
                    d="M4,18q-1.25,0-2.13-0.88T1,15V9Q1,7.75 1.88,6.88T4,6H17.5q1.25,0 2.13,0.88T20.5,9v6q0,1.25-0.88,2.13T17.5,18H4Zm17.5-3.5v-5H22q0.43,0 0.71,0.29T23,10.5v3q0,0.42-0.29,0.71T22,14.5H21.5Z" />
            </svg>
        </div>

        <span v-if="props.showPercentage" class="battery-widget__text">
            {{ level }}%
        </span>
    </div>
</template>

<style scoped lang="scss">
.battery-widget {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: #ffffff;
    font-size: 13px;
    font-weight: 500;
    user-select: none;

    &__icon {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 25px;
        height: 25px;

        svg {
            width: 25px;
            height: 25px;
        }

        &.is-empty {
            color: #ff4d4f; // Красный при критическом заряде
        }

        &.is-low {
            color: #faad14; // Оранжевый при низком
        }

        &.is-charging {
            color: #52c41a; // Зеленый при зарядке
        }
    }

    &__text {
        line-height: 1;
        font-variant-numeric: tabular-nums; // Чтобы цифры не «прыгали» при изменении
    }
}
</style>
