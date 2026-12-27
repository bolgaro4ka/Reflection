<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { auth } from '@/api/api'

const router = useRouter()
const login = ref('')
const password = ref('')

const handleSubmit = async () => {
    try {
        await auth.login(login.value, password.value)
        console.log('Login successful')
        router.push('/desktop')
    } catch (error) {
        console.error('Login failed', error)
    }
}

const date = ref(Date.now())
const currentUrl = window.location.href.slice(0, -1).replaceAll('https://', '').replaceAll('http://', '')
let timer: ReturnType<typeof setInterval>

const formattedDate = computed(() => {
    return new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    })
        .format(date.value)
        .replace(' г.', '')
})

onMounted(() => {
    timer = setInterval(() => {
        date.value = Date.now()
    }, 1000)
})

onUnmounted(() => {
    clearInterval(timer)
})
</script>

<template>
    <div class="fs wrapper">
        <div class="data__row">
            <p class="fc">{{ formattedDate }}</p>
        </div>
        <div class="content">
            <p>Many Sessions</p>
            <form class="col form" @submit.prevent="handleSubmit" @keypress.enter="handleSubmit">
                <input v-model="login" type="text" id="login" label="login" />
                <input v-model="password" type="password" id="password" label="password" />
            </form>
        </div>
        <div class="url">
            <p>{{ currentUrl }}</p>
        </div>
    </div>
</template>

<style lang="scss" scoped>
.data__row {
    display: flex;
    width: 100vw;
    background-color: #222;
    height: 20px;
    justify-content: center;
    align-items: center;
}

.url {
    text-align: center;
}

.content {
    width: 100%;
    height: calc(100% - 50px);
    justify-content: center;
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 20px;
}

.wrapper {
    background-image: url('https://images.wallpaperscraft.ru/image/single/nochnoj_gorod_vid_sverhu_noch_117531_3840x2160.jpg');
    background-size: cover;
    background-repeat: no-repeat;
}

.form {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;

    input {
        width: 300px;
        height: 30px;
        outline: none;
        border: none;
        // border-radius: 10px;
        padding: 10px;
        background-color: #222;
        color: white;
    }


}

p {
    color: white;
    font-size: small;
}
</style>