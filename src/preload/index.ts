/**
 * 小熊番茄 —— preload 桥（contextBridge，通道白名单）
 */
import { contextBridge, ipcRenderer } from 'electron'

const INVOKE_ALLOWED = new Set([
  'pc:settings:get',
  'pc:settings:patch',
  'pc:settings:set-password',
  'pc:settings:verify-password',
  'pc:exam:report',
  'pc:sleep:snooze',
  'pc:sleep:dismiss',
  'pc:subjects:list',
  'pc:subjects:create',
  'pc:subjects:rename',
  'pc:subjects:remove',
  'pc:tasks:list',
  'pc:tasks:today',
  'pc:tasks:create',
  'pc:tasks:update',
  'pc:tasks:complete',
  'pc:tasks:reopen',
  'pc:tasks:remove',
  'pc:tasks:postpone-today',
  'pc:tasks:add-to-today',
  'pc:pomodoro:snapshot',
  'pc:pomodoro:start',
  'pc:pomodoro:pause',
  'pc:pomodoro:resume',
  'pc:pomodoro:abandon',
  'pc:pomodoro:skip-break',
  'pc:pomodoro:switch-task',
  'pc:notes:add',
  'pc:notes:by-pomodoro',
  'pc:quickadd:submit',
  'pc:distractions:today',
  'pc:distractions:by-pomodoro',
  'pc:distractions:mark-fp',
  'pc:reviews:due',
  'pc:reviews:scheduled-tomorrow',
  'pc:reviews:complete',
  'pc:monitor:foreground',
  'pc:monitor:foreign-foreground',
  'pc:list:edit',
  'pc:stats:today',
  'pc:stats:subject',
  'pc:stats:trend',
  'pc:stats:records',
  'pc:stats:personal',
  'pc:stats:calendar',
  'pc:stats:heatmap',
  'pc:export:csv',
  'pc:manual:add',
  'pc:backup:export',
  'pc:backup:import',
  'pc:stats:week',
  'pc:float:position',
  'pc:float:toggle',
  'pc:float:set-click-through',
  'pc:shield:back',
  'pc:window:show-main',
  'pc:app:version',
  'pc:diagnostics:export',
  'pc:update:check',
  'pc:update:open-url',
  'pc:stats:web',
  'pc:companion:status',
  'pc:companion:register',
  'pc:companion:unregister',
  'pc:companion:open-folder'
])

export interface PcEvent {
  type: string
  data?: unknown
}

contextBridge.exposeInMainWorld('pc', {
  invoke<T = unknown>(channel: string, payload?: unknown): Promise<T> {
    if (!INVOKE_ALLOWED.has(channel)) return Promise.reject(new Error(`channel not allowed: ${channel}`))
    return ipcRenderer.invoke(channel, payload)
  },
  onEvent(callback: (e: PcEvent) => void): void {
    ipcRenderer.on('pc:event', (_e, data) => callback(data as PcEvent))
  }
})
