
/**
 * ambient.ts —— 白噪音音频引擎（DOM 层门面）
 * 纯逻辑与波形合成在 ambient-core.ts；本文件只做 AudioContext 包装。
 * 设计原则：数据不出本机（全部本地合成）；惰性创建 AudioContext（需用户手势）。
 */
import {
  clampVolume,
  loadAmbientPrefs,
  saveAmbientPrefs,
  synthBuffer,
  type AmbientType,
  type AudioBufferLike,
  type AudioCtxLike,
} from './ambient-core'

export { AMBIENT_LABELS, AMBIENT_TYPES, clampVolume, loadAmbientPrefs, saveAmbientPrefs } from './ambient-core'
export type { AmbientPrefs, AmbientType } from './ambient-core'
export { DEFAULT_AMBIENT_PREFS } from './ambient-core'

export class AmbientEngine {
  private ctx: AudioContext | null = null
  private src: AudioBufferSourceNode | null = null
  private gain: GainNode | null = null
  private buffers = new Map<AmbientType, AudioBufferLike>()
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
      buf = synthBuffer(this.ctx as unknown as AudioCtxLike, type)
      this.buffers.set(type, buf)
    }

    const src = this.ctx.createBufferSource()
    src.buffer = buf as AudioBuffer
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
