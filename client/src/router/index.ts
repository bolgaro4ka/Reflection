import LockScreen from '@/pages/LockScreen/LockScreen.vue'
import { createRouter, createMemoryHistory } from 'vue-router'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: LockScreen},
    { path: '/desktop', component: () => import('@/pages/Desktop/Desktop.vue')}
  ],
})

export default router
