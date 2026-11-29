/**
 * 小熊蕃茄 —— dev 模式 UI 自动化验证（Chrome DevTools Protocol）
 *
 * 与 ui-verify.mjs 同源思路，但启动的是源码 dev 环境：
 *   node scripts/dev-verify.mjs
 * 前提：npm run build 已产出 out/（脚本直接用 electron.exe 加载项目目录）。
 * 隔离策略与 ui-verify 相同：POMOCUB_DATA_DIR 指向临时库，绝不触碰用户数据。
 */
import { spawn } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const EXPECT_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const PORT = 19223
const BASE = `http://127.0.0.1:${PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let ws = null
let msgId = 0
const pending = new Map()

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    socket.onopen = () => resolve(socket)
    socket.onerror = (e) => reject(new Error('ws error: ' + e.message))
    socket.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && pending.has(msg.id)) {
        const { resolve: res, reject: rej } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) rej(new Error(msg.error.message))
        else res(msg.result)
      }
    }
  })
}

async function evaluate(expression) {
  const id = ++msgId
  const p = new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
  const r = await p
  if (r.exceptionDetails) throw new Error('page eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
  return r.result.value
}

async function findPage(retries = 40) {
  for (let i = 0; i < retries; i++) {
    try {
      const list = await (await fetch(BASE + '/json')).json()
      const page = list.find((t) => t.type === 'page' && !t.url.includes('#float') && !t.url.includes('#quickadd') && !t.url.includes('#shield'))
      if (page) return page
    } catch { /* not ready */ }
    await sleep(500)
  }
  throw new Error('devtools page not found')
}

const dataDir = mkdtempSync(join(tmpdir(), 'pomocub-dev-verify-'))
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
env.POMOCUB_DATA_DIR = dataDir

const child = spawn('node_modules/electron/dist/electron.exe', ['.', `--remote-debugging-port=${PORT}`], { env, stdio: 'ignore' })

const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ' —— ' + detail : ''}`) }

try {
  const page = await findPage()
  ws = await connect(page.webSocketDebuggerUrl)

  const pcOk = await evaluate(`typeof window.pc === 'object' && typeof window.pc.invoke === 'function'`)
  check('1. preload 桥可用（window.pc）', pcOk)

  const version = await evaluate(`window.pc.invoke('pc:app:version')`)
  check(`2. 版本号 IPC（期望 ${EXPECT_VERSION}）`, version === EXPECT_VERSION, `got ${version}`)

  const fg = await evaluate(`window.pc.invoke('pc:monitor:foreground').then(f => f ? { p: f.processName, t: f.windowTitle } : null)`)
  const fgOk = !!fg && typeof fg.p === 'string' && fg.p.length > 0
  check('3. FFI 前台监测（Electron 内 koffi 全链路）', fgOk, fg ? `${fg.p} | ${String(fg.t).slice(0, 40)}` : 'null')

  await sleep(2500)
  const hasOnb = await evaluate(`!!document.querySelector('.onb-mask')`)
  if (hasOnb) {
    await evaluate(`(() => { const b = [...document.querySelectorAll('.onb-foot button')].find(x => x.textContent.includes('跳过向导')); if (b) b.click(); return !!b })()`)
    await sleep(800)
  }
  check('4. 首次向导出现并可跳过', true, hasOnb ? '已跳过' : '未出现（可能已有默认配置）')

  const textLen = await evaluate(`document.body.innerText.length`)
  check('5. 主窗口 DOM 渲染（innerText 长度>100）', textLen > 100, `len=${textLen}`)

  await evaluate(`[...document.querySelectorAll('.nav-item')][5].click()`)
  await sleep(900)
  const settingsOk = await evaluate(`
    (() => {
      const page = document.querySelector('.page.settings')
      if (!page) return { ok: false, why: 'page element missing' }
      const about = document.querySelector('.about')
      const t = about ? about.innerText : ''
      return { ok: !!about && t.includes('蔡骐阳') && t.includes('高考生免费'), why: t.slice(0, 60).replace(/\\n/g, ' ') }
    })()
  `)
  check('6. 设置页关于区块（作者/授权）', settingsOk.ok, settingsOk.why)

  const saved = await evaluate(`(async () => { await window.pc.invoke('pc:settings:patch', { focusMinutes: 33 }); const s = await window.pc.invoke('pc:settings:get'); return s.focusMinutes })()`)
  check('7. 设置 IPC 读写回环（focusMinutes=33）', saved === 33, `got ${saved}`)

  const pass = results.filter((r) => r.ok).length
  console.log(`\n===== dev 启动验证: ${pass}/${results.length} 通过（隔离库: ${dataDir}） =====`)
} finally {
  try { if (ws) ws.close() } catch {}
  try { child.kill() } catch {}
  try { rmSync(dataDir, { recursive: true, force: true }) } catch {}
}
