/**
 * 小熊蕃茄 —— 检查更新
 *
 * 设计原则（诚实不越界）：
 *  - opt-in：设置里默认关闭，用户主动打开才会在启动/每 24h 查询一次
 *  - 只查询 GitHub Releases 的最新版本号，绝不自动下载、绝不静默安装
 *  - 发现新版本 → 小熊气泡提醒一次；网络失败 → 静默（写日志），绝不打扰
 */
import { isNewerVersion } from '../../shared/update'

const RELEASE_API = 'https://api.github.com/repos/NameGodGH/PomoCub/releases/latest'

export interface UpdateCheckResult {
  ok: boolean
  current: string
  latest?: string
  hasUpdate?: boolean
  url?: string
  error?: string
}

/** 可注入的最小 fetch 形状（测试用假实现，不必真联网） */
export type FetchFn = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> }
) => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>

export interface LatestRelease {
  tag: string
  url: string
}

export async function fetchLatestRelease(fetchFn: FetchFn = fetch as FetchFn): Promise<LatestRelease> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 10_000)
  try {
    const res = await fetchFn(RELEASE_API, {
      signal: ac.signal,
      headers: { 'User-Agent': 'PomoCub-Update-Check', Accept: 'application/vnd.github+json' }
    })
    if (!res.ok) throw new Error(`HTTP ${res.status ?? '?'}`)
    const data = (await res.json()) as { tag_name?: string; html_url?: string }
    if (!data.tag_name) throw new Error('响应缺少 tag_name')
    return { tag: data.tag_name, url: data.html_url ?? RELEASE_API }
  } finally {
    clearTimeout(timer)
  }
}

export async function checkForUpdate(
  currentVersion: string,
  fetchFn: FetchFn = fetch as FetchFn
): Promise<UpdateCheckResult> {
  try {
    const { tag, url } = await fetchLatestRelease(fetchFn)
    return { ok: true, current: currentVersion, latest: tag, hasUpdate: isNewerVersion(tag, currentVersion), url }
  } catch (err) {
    return { ok: false, current: currentVersion, error: err instanceof Error ? err.message : String(err) }
  }
}
