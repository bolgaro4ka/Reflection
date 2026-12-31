<script setup lang="ts">
import { auth } from '@/api/api';
import { APPS } from '@/applications/registry'
import AppIcon from '@/components/common/AppIcon/AppIcon.vue'
import { useProcessStore } from '@/stores/processes'
import { ref } from 'vue';

const emit = defineEmits<{ (e: 'launch'): void }>()
const processes = useProcessStore()

const launch = (appId: string) => {
    processes.launch(appId)
    emit('launch')
}

const username = (await auth.me()).user.username
</script>

<template>
    <div class="start__menu">
        <div class="start__apps">
            <template v-for="app in APPS">
                <button v-if="!app?.hidden" type="button" class="start__app" @click="launch(app.id)" :key="app.id">
                    <AppIcon :app-id="app.id" :size="32" />
                    <span>{{ app.title }}</span>
                </button>
            </template>
        </div>
        <div class="actions">
            <div class="user__info">
                <p>{{ username }}</p>
            </div>
            <div>
                <RouterLink to="/">
                    <div class="log__out">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px"
                            fill="#e3e3e3">
                            <path
                                d="M5,21q-0.83,0-1.41-0.59T3,19V5Q3,4.17 3.59,3.59T5,3h7V5H5V19h7v2H5Zm11-4l-1.38-1.45L17.18,13H9V11h8.18L14.63,8.45L16,7l5,5l-5,5Z" />
                        </svg>
                        <!-- <p>Logout</p> -->
                    </div>

                </RouterLink>
            </div>
        </div>
    </div>
</template>

<style lang="scss" scoped>
.start__menu {
    position: fixed;
    bottom: 40px;
    left: 0;
    background-color: #222;
    width: 500px;
    height: 500px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;

}

.log__out {
    display: flex;
    text-decoration: none;
    color: white;
    align-items: center;
    gap: 10px;
    justify-content: end;
}

.user__info {
    color: white;
}

.actions {
    border-top: 2px solid #888;
    padding: 8px;
    display: flex;
    justify-content: space-between;

}

.start__apps {
    display: flex;
    flex-direction: column;
    padding: 8px;
}

.start__app {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 200px;
    padding: 12px 4px;
    background: transparent;
    color: #e3e3e3;
    font-size: 12px;
    cursor: pointer;
    border-top: 1px solid #888 !important;
    border: none;

    &:hover,
    &:focus-visible {
        background: rgba(255, 255, 255, 0.08);
    }
}
</style>