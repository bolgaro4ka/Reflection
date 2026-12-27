// stores/settings.ts
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { debounce } from '@/utils/debounce'
import { settings, type Settings } from '@/api/api'
// import { api } from '@/api' // ваш axios / fetch клиент

export interface AppSettings {
  theme: 'light' | 'dark' | 'system'
  language: string
  notifications: {
    email: boolean
    sound: boolean
  }
}

const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  version: 1,
  wallpaper: null,
  sound: {
    soundLevels: {
      common: 50,
      music: 50,
        effects: 50,
    },
    equalizerLevels: {
      '1000': 50,
        '2000': 50,
        '4000': 50,
        '8000': 50,
    }
  },
    taskbar: { pinned: [], },
}

export const useSettingsStore = defineStore('settings', () => {
  const config = ref<Settings>()

  // Статусы для UI (показать спиннер, галочку "Сохранено" или ошибку)
  const isLoading = ref(false)
  const isSaving = ref(false)
  const saveError = ref<string | null>(null)

  // Флаг, чтобы watch не сработал в момент первичной загрузки с сервера
  let isInitialized = false

  // 1. Загрузка настроек с сервера при старте приложения / авторизации
  async function fetchSettings() {
    isLoading.value = true
    try {
      const serverData = await settings.get()
      config.value = serverData
    } finally {
      isLoading.value = false
      // Включаем слежение только ПОСЛЕ того, как данные записались в стейт
      setTimeout(() => {
        isInitialized = true
      }, 0)
    }
  }

  // 2. Отправка на сервер с задержкой (дебаунс 1000 мс)
  const debouncedSave = debounce(async (newConfig: Settings) => {
    isSaving.value = true
    saveError.value = null
    try {
      await settings.save(newConfig)
    } catch (e) {
      saveError.value = 'Не удалось сохранить настройки'
      // Здесь можно откатить изменения или показать уведомление (toast)
    } finally {
      isSaving.value = false
    }
  }, 1000)

  // 3. Автоматическое отслеживание любых изменений в config
  watch(
    config,
    (newVal) => {
      if (!isInitialized) return
      debouncedSave(newVal as Settings)
    },
    { deep: true },
  )

  // Сброс к заводским (автоматически триггернет watch и отправит на сервер)
  function resetSettings() {
    config.value = structuredClone(DEFAULT_SETTINGS)
  }

  // Импорт из файла (тоже автоматически сохранится на сервер через watch)
  async function importSettings(file: File) {
    const text = await file.text()
    const parsed = JSON.parse(text)
  }

  // Экспорт в JSON остается без изменений
  function exportSettings() {
    const dataStr = JSON.stringify(config.value, null, 2)
    const blob = new Blob([dataStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `settings-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  return {
    config,
    isLoading,
    isSaving,
    saveError,
    fetchSettings,
    resetSettings,
    importSettings,
    exportSettings,
  }
})
