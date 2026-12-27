<script setup lang="ts">
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue'
import { useProcessStore } from '@/stores/processes'

const store = useProcessStore()
</script>

<template>
    <WindowFrame>
        <div class="info">
            <h1>Reflection Early Alpha</h1>
        </div>
    </WindowFrame>
</template>

<style scoped lang="scss">
.info {
    padding: 16px;
    font-size: 13px;

    ul {
        margin-top: 12px;
        list-style: none;
    }

    li {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        padding: 4px 0;
    }

    button {
        padding: 2px 10px;
        border: 1px solid #525252;
        border-radius: 4px;
        background: #2b2b2b;
        color: #fff;
        cursor: pointer;
    }
}
</style>
