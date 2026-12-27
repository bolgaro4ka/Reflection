<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon/AppIcon.vue'
import { useProcessStore } from '@/stores/processes'

const store = useProcessStore()
</script>

<template>
    <div class="taskbar">
        <button v-for="p in store.processes" :key="p.pid" type="button" class="taskbar__item"
            :class="{ 'is-active': p.isFocused }" :title="p.title" @click="store.toggleFromTaskbar(p.pid)"
            @mousedown.middle.prevent @auxclick.middle="p.close()">
            <AppIcon :app-id="p.appId" :size="18" />
            <span>{{ p.title }}</span>
        </button>
    </div>
</template>

<style scoped lang="scss">
.taskbar {
    display: flex;
    gap: 4px;
    height: 100%;
    overflow: hidden;

    &__item {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 0 1 160px;
        min-width: 40px;
        padding: 0 10px;
        border: none;
        border-bottom: 2px solid #777;
        background: transparent;
        color: #e3e3e3;
        font-size: 12px;
        cursor: pointer;

        svg {
            flex: none;
        }

        span {
            overflow: hidden;
            white-space: nowrap;
            text-overflow: ellipsis;
        }

        &:hover,
        &:focus-visible {
            background: rgba(255, 255, 255, 0.08);
        }

        &.is-active {
            background: rgba(255, 255, 255, 0.12);
            border-bottom-color: #eee;
        }
    }
}
</style>
