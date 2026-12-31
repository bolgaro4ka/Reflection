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
    <div aria-hidden="true" v-html="icon" style="width: 16px; height: 16px;"></div>
</template>

<style scoped>
</style>