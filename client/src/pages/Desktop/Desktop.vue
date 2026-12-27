<script setup lang="ts">
import WindowManager from '@/components/common/WindowManager/WindowManager.vue';
import Panel from './components/Panel.vue';




</script>

<template>
    <div class="desktop fs col">
        <div class="workspace">
            <WindowManager />
        </div>
        <Panel />
    </div>
</template>

<style lang="scss" scoped>
.desktop {
    overflow: hidden;
}

.workspace {
    position: relative;
    flex: 1;
    min-height: 0;
    background-image: url('https://images.wallpaperscraft.ru/image/single/nochnoj_gorod_vid_sverhu_noch_117531_3840x2160.jpg');
    background-size: cover;
    background-repeat: no-repeat;
}
</style>