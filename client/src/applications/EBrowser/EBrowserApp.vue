<script setup lang="ts">
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue';
import { ref } from 'vue';

const url = ref('https://wikipedia.com/');


</script>

<template>
    <WindowFrame>
        <div class="eb">
            <div class="url">
                <input v-model="url">
            </div>
            <iframe :src="url" frameborder="0" style="width: 100%; height: 100%;"></iframe>
        </div>
    </WindowFrame>
</template>

<style lang="scss" scoped>
.url {
    position: absolute;
    left: 0;
    top: 20px;
}

.eb {
    width: 100%;
    height: 100%;
    overflow-y: hidden;
}

iframe {
    padding: 0;
    margin: 0;
    border: none;
    width: 100%;
    height: 100%;
}
</style>