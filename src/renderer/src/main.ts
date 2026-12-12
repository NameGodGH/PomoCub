/**
 * 小熊番茄 —— 渲染层入口：按 hash 分发四个视图
 *  （默认）主界面 / #float 悬浮窗 / #quickadd 快速添加 / #quickadd-note 速记 / #shield 遮挡层
 */
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import FloatApp from './float/FloatApp.vue'
import QuickAddApp from './quickadd/QuickAddApp.vue'
import ShieldApp from './shield/ShieldApp.vue'
import './styles/main.css'

const hash = window.location.hash

let root: ReturnType<typeof createApp>
let quickaddMode: 'task' | 'note' = 'task'

if (hash.startsWith('#float')) {
  root = createApp(FloatApp)
} else if (hash.startsWith('#shield')) {
  root = createApp(ShieldApp)
} else if (hash.startsWith('#quickadd-note')) {
  quickaddMode = 'note'
  root = createApp(QuickAddApp, { mode: quickaddMode })
} else if (hash.startsWith('#quickadd')) {
  root = createApp(QuickAddApp, { mode: quickaddMode })
} else {
  root = createApp(App)
}

root.use(createPinia())
root.mount('#app')
