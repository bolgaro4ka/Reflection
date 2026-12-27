<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { EQ_LIMIT, useSoundStore } from '@/stores/sound'
import { BANDS, type Channel } from '@/system/audio'
import GRange from '../common/GRange.vue'

const sound = useSoundStore()

const channels: { id: Channel; label: string }[] = [
    { id: 'common', label: 'Общая' },
    { id: 'music', label: 'Музыка' },
    { id: 'effects', label: 'Эффекты' },
]
const bands = BANDS.map((id) => ({ id, label: Number(id) < 1000 ? id : `${Number(id) / 1000}к` }))

const isOpen = ref(false)
const root = ref<HTMLElement | null>(null)
const value = (e: Event) => Number((e.target as HTMLInputElement).value)

const onPointerDown = (e: PointerEvent) => {
    if (!root.value?.contains(e.target as Node)) isOpen.value = false
}
const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') isOpen.value = false
}

onMounted(() => {
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
})
onUnmounted(() => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('keydown', onKeyDown, true)
})
</script>

<template>
    <div ref="root" class="equalizer">
        <button type="button" class="equalizer__toggle" aria-label="Настройки звука" :aria-expanded="isOpen"
            :title="`Громкость: ${Math.round(sound.soundLevels.common * 100)}%`" @click="isOpen = !isOpen">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6"
                stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
                <path d="M4 9h4l5-4v14l-5-4H4z" />
                <path v-if="sound.soundLevels.common === 0" d="M17 9l5 6M22 9l-5 6" />
                <path v-else d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />
            </svg>
        </button>

        <div v-if="isOpen" class="equalizer__popup">
            <div v-for="c in channels" :key="c.id" class="equalizer__row">
                <p>{{ c.label }}</p>

                <GRange type="range" :pause-animation="!sound.isPlaying[c.id]" :amplitude="4" :color="'white'" :wave-count="3" :height="20" :min="0" :max="1" :step="0.01" :value="sound.soundLevels[c.id]" v-model="sound.soundLevels[c.id]" :aria-label="`Громкость: ${c.label}`" @input="sound.setLevel(c.id, value($event))" />
                <p class="equalizer__value">{{ Math.round(sound.soundLevels[c.id] * 100) }}</p>
                <button type="button" :aria-label="`Проверить: ${c.label}`" title="Проверить звук"
                    @click="sound.playTest(c.id)">▶</button>
            </div>

            <div class="equalizer__head">
                <p>Эквалайзер, дБ</p>
                <button type="button" @click="sound.resetEqualizer()">Сбросить</button>
            </div>

            <div class="equalizer__bands">
                <label v-for="b in bands" :key="b.id">
                    <p>{{ sound.equalizerLevels[b.id] > 0 ? '+' : '' }}{{ sound.equalizerLevels[b.id] }}</p>
                    <input type="range" :aria-label="`${b.id} Гц`" :min="-EQ_LIMIT" :max="EQ_LIMIT" step="1" :value="sound.equalizerLevels[b.id]"
                        @input="sound.setBand(b.id, value($event))" />
                    <p>{{ b.label }}</p>
                </label>
            </div>
        </div>
    </div>
</template>

<style scoped lang="scss">
.equalizer {
    position: relative;
    display: flex;
    height: 100%;

    button {
        border: none;
        border-radius: 4px;
        background: transparent;
        color: #e3e3e3;
        cursor: pointer;

        &:hover,
        &:focus-visible {
            background: rgba(255, 255, 255, 0.1);
        }
    }

    input {
        accent-color: #fff;
    }

    &__toggle {
        display: flex;
        align-items: center;
        padding: 0 8px;
    }

    &__popup {
        position: absolute;
        right: 0;
        bottom: calc(100% + 8px);
        z-index: 10;
        width: 400px;
        max-width: calc(100vw - 16px);
        padding: 16px;
        background: #2b2b2b;
        border: 1px solid #454545;
        border-radius: 8px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
        color: #e3e3e3;
        font-size: 12px;
    }

    &__row {
        display: grid;
        grid-template-columns: 60px 1fr 28px 24px;
        align-items: center;
        gap: 8px;
        height: 32px;

        input {
            width: 100%;
        }

        button {
            height: 24px;
        }
    }

    &__value {
        text-align: right;
    }

    &__head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin: 12px 0 8px;
        padding-top: 12px;
        border-top: 1px solid #454545;

        button {
            padding: 4px 8px;
        }
    }

    &__bands {
        display: flex;
        justify-content: space-between;

        label {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 6px;
            flex: 1;
            min-width: 0;
        }

        input {
            writing-mode: vertical-lr;
            direction: rtl;
            height: 110px;
        }
    }
}
</style>