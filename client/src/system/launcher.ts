import { files, type Scope } from '@/api/api'
import { useProcessStore } from '@/stores/processes'
import { classify } from './fileKind'

/**
 * Открыть файл в подходящем приложении.
 *   image / audio / video → media-viewer
 *   text                  → notepad
 *   остальное             → скачать браузером
 */
export async function openFile(path: string, scope: Scope, name: string) {
  const processes = useProcessStore()

  if (/\.(html?|xhtml|mhtml|pdf|svg)$/i.test(name)) {
    processes.launch('browser', { props: { path, scope, request: Date.now() } })
    return
  }

  if (/\.(exe|msi|bat)$/i.test(name)) {
    processes.launch('streamer', { props: { path, scope } })
    return
  }

  const kind = classify(name, false)

  if (kind === 'image' || kind === 'audio' || kind === 'video') {
    processes.launch('media-viewer', { props: { path, scope } })
    return
  }
  if (kind === 'text') {
    processes.launch('notepad', { props: { path, scope } })
    return
  }

  await files.download(path, scope)
}

/** Запуск приложения с произвольными пропсами */
export function launchApp(appId: string, props?: Record<string, unknown>) {
  return useProcessStore().launch(appId, props ? { props } : {})
}
