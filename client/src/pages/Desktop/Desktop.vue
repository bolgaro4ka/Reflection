<script setup lang="ts">
import WindowFrame from '@/components/common/WindowFrame/WindowFrame.vue';
import Panel from './components/Panel.vue';




</script>

<template>
    <div>
        <WindowFrame />
        <div class="desktop fs">
            <div class="workspace"></div>
            <Panel />
        </div>
    </div>
</template>

<style lang="scss" scoped>
.desktop {}

.workspace {
    width: 100%;
    height: calc(100% - 40px);
    background-image: url('https://images.wallpaperscraft.ru/image/single/nochnoj_gorod_vid_sverhu_noch_117531_3840x2160.jpg');
    background-size: cover;
    background-repeat: no-repeat;
}
</style>