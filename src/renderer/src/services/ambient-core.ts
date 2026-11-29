
/**
 * ambient-core.ts —— 白噪音纯逻辑层（零 DOM 类型，node 侧测试可安全引用）
 * 音频上下文包装在 ambient.ts；本文件只含类型表/偏好存取/波形合成算法。
 */

export const AMBIENT_TYPES = ['rain', 'white', 'pink', 'brown'] as const
export type AmbientType = (typeof AMBIENT_TYPES)[number]

export const AMBIENT_LABELS: Record<AmbientType, string> = {
  rain: '雨声 🌧️',
  white: '白噪音 ⬜',
  pink: '粉噪音 🩷',
  brown: '棕噪音 🟤',
}

/** 音量钳制到 0..1，保留两位精度（避免 slider 浮点尾巴） */
export function clampVolume(v: number): number {
  if (!Number.isFinite(v)) return 0.5
  return Math.round(Math.min(1, Math.max(0, v)) * 100) / 100
}

export interface AmbientPrefs {
  type: AmbientType
  volume: number
}

export const DEFAULT_AMBIENT_PREFS: AmbientPrefs = { type: 'rain', volume: 0.5 }

const LS_KEY = 'pomocub.ambient'

/** 读取本地偏好（损坏数据回退默认值） */
export function loadAmbientPrefs(storage: { getItem(key: string): string | null }): AmbientPrefs {
  try {
    const raw = storage.getItem(LS_KEY)
    if (!raw) return { ...DEFAULT_AMBIENT_PREFS }
    const obj = JSON.parse(raw) as Partial<AmbientPrefs>
    const type = AMBIENT_TYPES.includes(obj.type as AmbientType)
      ? (obj.type as AmbientType)
      : DEFAULT_AMBIENT_PREFS.type
    const volume = typeof obj.volume === 'number' ? clampVolume(obj.volume) : DEFAULT_AMBIENT_PREFS.volume
    return { type, volume }
  } catch {
    return { ...DEFAULT_AMBIENT_PREFS }
  }
}

export function saveAmbientPrefs(storage: { setItem(key: string, value: string): void }, prefs: AmbientPrefs): void {
  try {
    storage.setItem(LS_KEY, JSON.stringify({ type: prefs.type, volume: clampVolume(prefs.volume) }))
  } catch {
    /* 存不了就算了，不影响使用 */
  }
}

/** 最小音频缓冲接口：DOM 的 AudioContext 天然兼容，node 测试侧无需 DOM lib */
export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array
}
export interface AudioCtxLike {
  sampleRate: number
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike
}

/** 生成 2 秒循环噪音 buffer（每类型只合成一次并缓存） */
export function synthBuffer(ctx: AudioCtxLike, type: AmbientType): AudioBufferLike {
  const seconds = 2
  const sampleRate = ctx.sampleRate
  const length = Math.floor(seconds * sampleRate)
  const buffer = ctx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)

  if (type === 'white') {
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  } else if (type === 'pink') {
    // Paul Kellet 近似粉噪
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.865 * b3 + w * 0.3104856
      b4 = 0.55 * b4 + w * 0.5329522
      b5 = -0.7616 * b5 - w * 0.016898
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
      b6 = w * 0.115926
    }
  } else if (type === 'brown') {
    let last = 0
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1
      last = (last + 0.02 * w) / 1.02
      data[i] = last * 3.5
    }
  } else {
    // rain：棕噪打底（雨幕）+ 白噪高频抖动（雨滴沙沙），首尾交叉淡化保证循环无缝
    let last = 0
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1
      last = (last + 0.02 * w) / 1.02
      const base = last * 3.0
      const drops = (Math.random() * 2 - 1) * 0.18
      data[i] = base * 0.8 + drops
    }
    const fade = Math.floor(sampleRate * 0.05)
    for (let i = 0; i < fade; i++) {
      const t = i / fade
      data[i] *= t
      data[length - 1 - i] *= t
    }
  }
  return buffer
}
