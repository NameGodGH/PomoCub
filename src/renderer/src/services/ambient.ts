
/**
 * ambient.ts — 白噪音引擎（纯渲染层，Web Audio 程序化合成，零音频资源文件）
 *
 * 设计原则：
 * - 数据不出本机：全部本地合成，无网络请求
 * - 轻量迭代：不打包音频，四种音色用算法生成 2 秒循环 buffer
 * - 惰性创建 AudioContext（浏览器要求用户手势后才能出声）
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
export function loadAmbientPrefs(storage: Pick<Storage, 'getItem'>): AmbientPrefs {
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

export function saveAmbientPrefs(storage: Pick<Storage, 'setItem'>, prefs: AmbientPrefs): void {
  try {
    storage.setItem(LS_KEY, JSON.stringify({ type: prefs.type, volume: clampVolume(prefs.volume) }))
  } catch {
    /* 存不了就算了，不影响使用 */
  }
}

/** 生成 2 秒循环噪音 buffer（每类型只合成一次并缓存） */
function synthBuffer(ctx: AudioContext, type: AmbientType): AudioBuffer {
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

export class AmbientEngine {
  private ctx: AudioContext | null = null
  private src: AudioBufferSourceNode | null = null
  private gain: GainNode | null = null
  private buffers = new Map<AmbientType, AudioBuffer>()
  private playingType: AmbientType | null = null

  get isPlaying(): boolean {
    return this.playingType !== null
  }

  get currentType(): AmbientType | null {
    return this.playingType
  }

  async start(type: AmbientType, volume: number): Promise<void> {
    this.stop()
    if (!this.ctx) this.ctx = new AudioContext()
    if (this.ctx.state === 'suspended') await this.ctx.resume()

    let buf = this.buffers.get(type)
    if (!buf) {
      buf = synthBuffer(this.ctx, type)
      this.buffers.set(type, buf)
    }

    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const gain = this.ctx.createGain()
    const now = this.ctx.currentTime
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(clampVolume(volume), now + 0.6) // 淡入防爆音
    src.connect(gain).connect(this.ctx.destination)
    src.start()
    this.src = src
    this.gain = gain
    this.playingType = type
  }

  /** 原地换音色/调音量；未在播放则无事发生 */
  async update(type?: AmbientType, volume?: number): Promise<void> {
    if (!this.playingType || !this.ctx || !this.gain) return
    if (volume !== undefined) {
      const now = this.ctx.currentTime
      this.gain.gain.cancelScheduledValues(now)
      this.gain.gain.setValueAtTime(this.gain.gain.value, now)
      this.gain.gain.linearRampToValueAtTime(clampVolume(volume), now + 0.15)
    }
    if (type !== undefined && type !== this.playingType) {
      await this.start(type, volume ?? 0.5)
    }
  }

  stop(): void {
    try {
      this.src?.stop()
    } catch {
      /* 已停止 */
    }
    this.src?.disconnect()
    this.gain?.disconnect()
    this.src = null
    this.gain = null
    this.playingType = null
  }
}

let shared: AmbientEngine | null = null
/** 页面级共享单例：专注页与休息页共用同一个引擎 */
export function getAmbientEngine(): AmbientEngine {
  if (!shared) shared = new AmbientEngine()
  return shared
}
