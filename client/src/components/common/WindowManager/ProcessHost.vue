<script setup lang="ts">
import { provide } from 'vue'
import { getApp } from '@/applications/registry'
import type { Process } from '@/stores/processes'
import { PROCESS_KEY } from '@/system/context'

const { process } = defineProps<{ process: Process }>()

// Процесс у хоста не меняется (key = pid), поэтому provide без реактивной обёртки
provide(PROCESS_KEY, process)
const app = getApp(process.appId)!
</script>

<template>
    <component :is="app.component" v-bind="process.props" />
</template>
