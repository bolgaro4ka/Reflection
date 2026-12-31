<script setup lang="ts">
import { computed } from 'vue'
import { classify, KIND_ICON } from './utils'

const props = defineProps<{
    name: string
    type: 'file' | 'directory'
    isSymlink?: boolean
}>()

const icon = computed(() => {
    if (props.isSymlink) return '🔗'
    return KIND_ICON[classify(props.name, props.type === 'directory')]
})
</script>

<template>
    <span class="fi" aria-hidden="true">{{ icon }}</span>
</template>

<style scoped>
.fi {
    display: inline-block;
    width: 1.3em;
    text-align: center;
    font-size: 1.15em;
    line-height: 1;
    flex-shrink: 0;
}
</style>