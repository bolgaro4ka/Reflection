<script setup lang="ts">
import { computed } from 'vue'
import { getApp } from '@/applications/registry'

const props = withDefaults(defineProps<{ appId: string; size?: number }>(), { size: 16 })
const svg = computed(() => getApp(props.appId)?.icon)
</script>

<template>
    <div v-html="svg"></div>
</template>
