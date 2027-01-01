import { defineAsyncComponent, markRaw, type Component } from 'vue'
import type { Size } from '@/system/types'

export interface AppDefinition {
  id: string
  title: string
  icon: string
  component: Component
  size: Size
  minSize?: Size
  singleInstance?: boolean
  hidden?: boolean
}

const lazy = (loader: Parameters<typeof defineAsyncComponent>[0]) =>
  markRaw(defineAsyncComponent(loader))

export const APPS: AppDefinition[] = [
  {
    id: 'notepad',
    title: 'Блокнот',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M3,18V16H15v2H3Zm0-5V11H21v2H3ZM3,8V6H21V8H3Z"/></svg>',
    component: lazy(() => import('./Notepad/Notepad.vue')),
    size: { width: 640, height: 420 },
  },
  {
    id: 'media-viewer',
    title: 'Просмотр медиа',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M4,20V4h16v16H4Zm2-2h12V6H6v12Zm2-2v-8l6,4l-6,4Z"/></svg>',
    component: lazy(() => import('./MediaViewer/MediaViewer.vue')),
    size: { width: 800, height: 600 },
    minSize: { width: 400, height: 300 },
    hidden: true,
  },
  {
    id: 'explorer',
    title: 'Проводник',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4h6l2,2h8q0.83,0 1.41,0.59Q22,7.18 22,8V18q0,0.82-0.59,1.41T20,20H4Zm0-2H20V8H11.18l-2-2H4V18Zm0,0V6V8V18Z"/></svg>',
    component: lazy(() => import('./FileManager/FileManager.vue')),
    size: { width: 900, height: 560 },
    minSize: { width: 500, height: 320 },
  },
  {
    id: 'system-info',
    title: 'О системе',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M11,17h2V11H11v6Zm1.71-8.29Q13,8.42 13,8q0-0.43-0.29-0.71T12,7T11.29,7.29T11,8q0,0.42 0.29,0.71T12,9t0.71-0.29ZM12,22q-2.07,0-3.9-0.79q-1.82-0.79-3.17-2.14Q3.58,17.73 2.79,15.9T2,12Q2,9.92 2.79,8.1Q3.58,6.27 4.93,4.93Q6.28,3.57 8.1,2.79Q9.93,2 12,2t3.9,0.79t3.17,2.14q1.35,1.35 2.14,3.17Q22,9.92 22,12t-0.79,3.9t-2.14,3.17q-1.35,1.35-3.17,2.14T12,22Zm0-2q3.35,0 5.68-2.32T20,12T17.68,6.32T12,4T6.33,6.32T4,12t2.33,5.68T12,20Zm0-8Z"/></svg>',
    component: lazy(() => import('./SystemInfo/SystemInfo.vue')),
    size: { width: 420, height: 300 },
  },
  {
    id: 'task-manager',
    title: 'Диспетчер задач',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M12,22L9,7.95L6.8,18H2V16H5.2L8.03,3H10l3.05,14.3L15,9h2l1.8,7H22v2H17.25l-1.2-4.7L14,22H12Z"/></svg>',
    component: lazy(() => import('./TaskManager/TaskManager.vue')),
    size: { width: 640, height: 420 },
    singleInstance: true,
  },
  {
    id: 'terminal',
    title: 'Терминал',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4H20q0.83,0 1.41,0.59Q22,5.18 22,6V18q0,0.82-0.59,1.41T20,20H4Zm0-2H20V8H4V18Zm3.5-1L6.1,15.6L8.68,13l-2.6-2.6L7.5,9l4,4l-4,4ZM12,17V15h6v2H12Z"/></svg>',
    component: lazy(() => import('./Terminal/TerminalApp.vue')),
    size: { width: 640, height: 420 },
    singleInstance: false,
  },
  {
    id: 'ebrowser',
    title: 'Веб-браузер (iframe)',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4H20q0.83,0 1.41,0.59Q22,5.18 22,6V18q0,0.82-0.59,1.41T20,20H4Zm0-2H20V8H4V18Z"/></svg>',
    component: lazy(() => import('./EBrowser/EBrowserApp.vue')),
    size: { width: 640, height: 420 },
    singleInstance: false,
  },
  {
    id: 'browser',
    title: 'Browser',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4H20q0.83,0 1.41,0.59Q22,5.18 22,6V18q0,0.82-0.59,1.41T20,20H4Zm0-2H20V8H4V18Z"/></svg>',
    component: lazy(() => import('./Browser/Browser.vue')),
    size: { width: 640, height: 420 },
    singleInstance: true,
  },
  {
    id: 'streamer',
    title: 'Streamer',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3"><path d="M4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4H20q0.83,0 1.41,0.59Q22,5.18 22,6V18q0,0.82-0.59,1.41T20,20H4Zm0-2H20V8H4V18Z"/></svg>',
    component: lazy(() => import('./Streamer/AppStream.vue')),
    size: { width: 640, height: 420 },
    singleInstance: true,
  }
]

export const getApp = (id: string) => APPS.find((app) => app.id === id)
