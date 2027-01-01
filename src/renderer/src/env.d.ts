/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>
  export default component
}

/** preload 暴露的桥（签名与 src/preload/index.ts 保持一致） */
interface PcBridge {
  invoke<T = unknown>(channel: string, payload?: unknown): Promise<T>
  /** 返回退订函数：页面/窗口卸载时调用，避免重复订阅累积 */
  onEvent(callback: (e: { type: string; data?: unknown }) => void): () => void
}

interface Window {
  pc: PcBridge
}

