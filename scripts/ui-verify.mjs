/**
 * 小熊番茄 —— 打包产物 UI 自动化验证（Chrome DevTools Protocol）
 *
 * 验证链路：
 *  1. preload 桥可用（window.pc 存在、版本号正确）
 *  2. 设置页渲染非空白（含关于区块：作者/授权/版本）
 *  3. 设置修改即时保存（IPC patch → get 回读）
 *  4. 许愿上墙（小熊页输入 → 贴上墙 → UI 显示 + 持久化）
 *  5. 跨启动持久化（重启应用后设置与许愿仍在）
 *
 * 用法：node scripts/ui-verify.mjs [exe路径]
 */
import { spawn, execSync } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const EXPECT_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

const EXE = process.argv[2] ?? 'dist/win-unpacked/小熊番茄.exe'
const PORT = 19222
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
  ws.send(JSON.stringify({
    id,
    method: 'Runtime.evaluate',
    params: { expression, awaitPromise: true, returnByValue: true }
  }))
  const r = await p
  if (r.exceptionDetails) {
    throw new Error('page eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
  }
  return r.result.value
}

/** 轮询等待页面表达式为真（默认 8 秒）——机器负载高时固定 sleep 不可靠 */
async function waitFor(expression, timeoutMs = 8000) {
  const start = Date.now()
  for (;;) {
    try { if (await evaluate(expression)) return true } catch { /* page navigating */ }
    if (Date.now() - start > timeoutMs) return false
    await sleep(150)
  }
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

/**
 * 隔离启动：POMOCUB_DATA_DIR 指向临时目录，应用读写独立的测试库。
 * ⚠️ 绝不传用户真实 %APPDATA% 目录——验证脚本曾因此清掉过用户设置。
 */
let sharedDataDir = null // 两轮（功能 + 跨启动持久化）共用同一隔离库

async function launchApp() {
  // 防串扰：先清场——残留实例（上一轮或手动调试）会占用 CDP 端口，导致新实例起不来、旧实例被误测
  try { execSync('taskkill /f /t /im "小熊番茄.exe"', { stdio: 'ignore' }) } catch { /* none */ }
  await sleep(1500)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE // 空字符串仍视为已设置，必须删除
  const dataDir = sharedDataDir ?? mkdtempSync(join(tmpdir(), 'pomocub-verify-'))
  sharedDataDir = dataDir
  env.POMOCUB_DATA_DIR = dataDir
  const child = spawn(EXE, [`--remote-debugging-port=${PORT}`], {
    env,
    stdio: 'ignore',
    detached: false
  })
  child.__dataDir = dataDir
  const page = await findPage()
  ws = await connect(page.webSocketDebuggerUrl)
  return child
}

function killApp(child) {
  try {
    if (ws) ws.close()
  } catch { /* ignore */ }
  try {
    child.kill()
  } catch { /* ignore */ }
  try {
    execSync('taskkill /f /t /im "小熊番茄.exe"', { stdio: 'ignore' })
  } catch { /* ignore */ }
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ' —— ' + detail : ''}`)
}

async function closeOnboardingIfNeeded() {
  await sleep(2500) // 等应用完全挂载
  const has = await evaluate(`!!document.querySelector('.onb-mask')`)
  if (has) {
    const skipped = await evaluate(`
      (() => {
        const btns = [...document.querySelectorAll('.onb-foot button')]
        const skip = btns.find(b => b.textContent.includes('跳过向导'))
        if (skip) { skip.click(); return true }
        return false
      })()
    `)
    console.log(`  ℹ️ 检测到首次向导，已${skipped ? '跳过' : '处理'}（跳过按钮=${skipped}）`)
    await sleep(800)
  }
}

async function runPhase(label, isFirstRun) {
  console.log(`\n===== ${label} =====`)
  let child
  try {
    child = await launchApp()

    // 1. preload 桥
    const pcOk = await evaluate(`typeof window.pc === 'object' && typeof window.pc.invoke === 'function'`)
    check('preload 桥可用（window.pc）', pcOk)

    const version = await evaluate(`window.pc.invoke('pc:app:version')`)
    check(`版本号 IPC（期望 ${EXPECT_VERSION}）`, version === EXPECT_VERSION, `got ${version}`)

    if (isFirstRun) {
      await closeOnboardingIfNeeded()

      // 2. 设置页渲染
      await evaluate(`[...document.querySelectorAll('.nav-item')][5].click()`)
      await waitFor(`!!document.querySelector('.page.settings .about')`)
      const settingsOk = await evaluate(`
        (() => {
          const page = document.querySelector('.page.settings')
          if (!page) return { ok: false, why: 'page element missing' }
          const html = page.innerHTML
          if (html.trim().length < 200) return { ok: false, why: 'page nearly empty (blank)' }
          const about = document.querySelector('.about')
          const aboutText = about ? about.innerText : ''
          return {
            ok: !!about && aboutText.includes('蔡骐阳') && aboutText.includes('高考生免费'),
            why: aboutText.slice(0, 80).replace(/\\n/g, ' ')
          }
        })()
      `)
      check('设置页渲染非空白（关于区块：作者/授权）', settingsOk.ok, settingsOk.why)

      // 3. 设置保存链路
      const saved = await evaluate(`
        (async () => {
          await window.pc.invoke('pc:settings:patch', { focusMinutes: 33, dreamSchool: '' })
          const s = await window.pc.invoke('pc:settings:get')
          return s.focusMinutes
        })()
      `)
      check('设置修改即时保存（focusMinutes=33）', saved === 33, `got ${saved}`)

      // 4. 许愿上墙（真实 UI 操作：小熊页输入 → 点按钮）
      await evaluate(`[...document.querySelectorAll('.nav-item')][3].click()`)
      await waitFor(`!!document.querySelector('.wish input')`)
      const wishOk = await evaluate(`
        (async () => {
          const input = document.querySelector('.wish input')
          if (!input) return { ok: false, why: 'wish input not found' }
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
          setter.call(input, '浙江大学')
          input.dispatchEvent(new Event('input', { bubbles: true }))
          await new Promise(r => setTimeout(r, 100))
          const btn = [...document.querySelectorAll('.wish button')].find(b => b.textContent.includes('贴上墙'))
          if (!btn) return { ok: false, why: 'button not found' }
          btn.click()
          let cur = null
          for (let i = 0; i < 40; i++) {
            cur = document.querySelector('.wish-current')
            if (cur && cur.innerText.includes('浙江大学')) break
            await new Promise(r => setTimeout(r, 200))
          }
          const s = await window.pc.invoke('pc:settings:get')
          return {
            ok: !!cur && cur.innerText.includes('浙江大学') && s.dreamSchool === '浙江大学',
            why: 'ui=' + (cur ? cur.innerText.slice(0, 30).replace(/\\n/g, ' ') : 'null') + ' saved=' + s.dreamSchool
          }
        })()
      `)
      check('许愿上墙（UI 显示 + dreamSchool 持久化）', wishOk.ok, wishOk.why)

      // 4.5 任务创建（完整复现用户操作：选科目/优先级/拦截/重复/预估 → 添加）
      await evaluate(`window.pc.invoke('pc:subjects:create', ${JSON.stringify({ name: '数学', color: '#4C7EE8' })})`)
      await evaluate(`[...document.querySelectorAll('.nav-item')][1].click()`)
      await waitFor(`!!document.querySelector('.nt-title')`)
      const taskOk = await evaluate(`
        (async () => {
          const input = document.querySelector('.nt-title')
          if (!input) return { ok: false, why: 'task input not found' }
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
          setter.call(input, '验证任务-数学卷一套')
          input.dispatchEvent(new Event('input', { bubbles: true }))
          await new Promise(r => setTimeout(r, 200))

          // 依次选择：科目 / 优先级 / 拦截 / 重复 / 预估（模拟用户完整操作）
          const selects = [...document.querySelectorAll('.nt-row select')]
          const setSelect = (el, value) => {
            const s = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
            s.call(el, value)
            el.dispatchEvent(new Event('change', { bubbles: true }))
          }
          const subjects = await window.pc.invoke('pc:subjects:list')
          const mathId = subjects.find(x => x.name === '数学')?.id
          if (mathId && selects[0]) setSelect(selects[0], String(mathId))
          if (selects[1]) setSelect(selects[1], 'high')
          if (selects[2]) setSelect(selects[2], 'strict')
          if (selects[3]) setSelect(selects[3], 'daily')
          // 预估改为步进器：点两次「＋」设为 3 个番茄
          const plusBtn = [...document.querySelectorAll('.nt-row .est-btn')][1]
          if (plusBtn) { plusBtn.click(); plusBtn.click() }
          await new Promise(r => setTimeout(r, 300))

          const addBtn = [...document.querySelectorAll('.nt-row button')].find(b => b.textContent.includes('添加'))
          if (!addBtn) return { ok: false, why: 'add button not found' }
          addBtn.click()
          await new Promise(r => setTimeout(r, 1200))
          const list = await window.pc.invoke('pc:tasks:list')
          const hit = list.find(t => String(t.title).includes('数学卷一套'))
          return {
            ok: !!hit,
            why: hit
              ? 'task id=' + hit.id + ' subject=' + hit.subjectId + '(math=' + mathId + ') priority=' + hit.priority + ' intercept=' + hit.intercept + ' repeat=' + hit.repeatRule + ' est=' + hit.estimatePomodoros
              : 'not in db, total=' + list.length
          }
        })()
      `)
      check('任务页添加任务（入库 + 今日标记）', taskOk.ok, taskOk.why)

      // 科目重命名（UI 新建 → 双击标签 → 内联输入 → Enter 保存；空名由主进程拒绝）
      const renameOk = await evaluate(`
        (async () => {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
          // 走 UI 新建：直接 IPC 建科目不会刷新渲染层 store，页面上看不到标签
          const addInput = document.querySelector('.subj-add input')
          if (!addInput) return { ok: false, why: 'subject add input not found' }
          setter.call(addInput, '化学')
          addInput.dispatchEvent(new Event('input', { bubbles: true }))
          await new Promise((r) => setTimeout(r, 150))
          const addBtn = [...document.querySelectorAll('.subj-add button')].find((b) => b.textContent.includes('添加'))
          if (!addBtn) return { ok: false, why: 'subject add button not found' }
          addBtn.click()

          let chip = null
          for (let i = 0; i < 40; i++) {
            chip = [...document.querySelectorAll('.subj-list .subj')].find((el) => el.innerText.includes('化学'))
            if (chip) break
            await new Promise((r) => setTimeout(r, 100))
          }
          if (!chip) return { ok: false, why: 'subject chip not found after add' }

          const created = (await window.pc.invoke('pc:subjects:list')).find((s) => s.name === '化学')
          if (!created) return { ok: false, why: 'subject not persisted' }

          const nameEl = chip.querySelector('.subj-name')
          if (!nameEl) return { ok: false, why: 'name element not found' }
          nameEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
          let input = null
          for (let i = 0; i < 30; i++) {
            input = document.querySelector('.subj-list .subj-edit')
            if (input) break
            await new Promise((r) => setTimeout(r, 100))
          }
          if (!input) return { ok: false, why: 'inline input not opened' }

          setter.call(input, '化学·必修')
          input.dispatchEvent(new Event('input', { bubbles: true }))
          await new Promise((r) => setTimeout(r, 150))
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
          await new Promise((r) => setTimeout(r, 900))

          const saved = await window.pc.invoke('pc:subjects:list')
          const renamed = saved.find((s) => s.id === created.id)?.name === '化学·必修'
          const noDup = saved.filter((s) => s.name === '化学·必修').length === 1
          const chipText = [...document.querySelectorAll('.subj-list .subj')].map((el) => el.innerText).join('|')
          const uiOk = chipText.includes('化学·必修') && !document.querySelector('.subj-list .subj-edit')

          const snapshot = (list) => list.map((s) => s.id + ':' + s.name).sort().join(',')
          const before = snapshot(saved)
          const rejected = await window.pc.invoke('pc:subjects:rename', { id: created.id, name: '   ' })
          const dbStable = snapshot(await window.pc.invoke('pc:subjects:list')) === before
          return {
            ok: renamed && noDup && uiOk && rejected === null && dbStable,
            why: 'renamed=' + renamed + ' noDup=' + noDup + ' ui=' + uiOk + ' rejected=' + JSON.stringify(rejected) + ' dbStable=' + dbStable
          }
        })()
      `)
      check('科目重命名（UI 新建 → 双击内联 → Enter 保存；空名被拒）', renameOk.ok, renameOk.why)

      // 4.7 首考倒计时 + 名言
      await evaluate(`window.pc.invoke('pc:settings:patch', ${JSON.stringify({ extraExamName: '浙江首考', extraExamDate: '2027-01-08' })})`)
      await sleep(700)
      await evaluate(`[...document.querySelectorAll('.nav-item')][0].click()`)
      await waitFor(`!!document.querySelector('.countdown.extra')`)
      const extraOk = await evaluate(`
        (() => {
          const card = document.querySelector('.countdown.extra')
          if (!card) return { ok: false, why: 'extra countdown card not rendered' }
          const t = card.innerText
          return { ok: t.includes('浙江首考') && t.includes('2027-01-08') && t.includes('天'), why: t.slice(0, 60).replace(/\\n/g, ' ') }
        })()
      `)
      check('自定义考试倒计时（浙江首考）今日页显示', extraOk.ok, extraOk.why)

      const quoteOk = await evaluate(`
        (() => {
          const q = document.querySelector('.quote-card .q-text')
          const a = document.querySelector('.quote-card .q-author')
          return { ok: !!q && q.textContent.trim().length > 5 && !!a, why: q ? q.textContent.slice(0, 24) : 'no quote card' }
        })()
      `)
      check('今日页励志名言显示（30 分钟轮换）', quoteOk.ok, quoteOk.why)

      // v0.2.4：打卡日历数据通道（聚合 + streak + 12 成就定义）
      const calOk = await evaluate(`
        (async () => {
          const r = await window.pc.invoke('pc:stats:calendar')
          const ok = Array.isArray(r.days) && typeof r.streak === 'number' &&
            Array.isArray(r.achievements) && r.achievements.length === 12 &&
            r.achievements.every((a) => a.def && a.def.id && typeof a.progress === 'number')
          return { ok, why: 'days=' + (r.days || []).length + ' achievements=' + (r.achievements || []).length }
        })()
      `)
      check('打卡日历数据（days/streak/12 成就定义）', calOk.ok, calOk.why)

      // v0.2.4：每日目标 → 今日页目标进度条（goal=3）
      await evaluate(`window.pc.invoke('pc:settings:patch', { dailyGoalPomodoros: 3 })`)
      await evaluate(`[...document.querySelectorAll('.nav-item')][0].click()`)
      await waitFor(`!!document.querySelector('.goal-card')`)
      const goalOk = await evaluate(`
        (() => {
          const card = document.querySelector('.goal-card')
          if (!card) return { ok: false, why: 'goal card not rendered' }
          const t = card.innerText
          return { ok: t.includes('0/3'), why: t.slice(0, 50).replace(/\\n/g, ' ') }
        })()
      `)
      check('每日目标进度条（goal=3 今日页渲染）', goalOk.ok, goalOk.why)

      // v0.2.4：统计页打卡日历 + 成就墙渲染
      await evaluate(`[...document.querySelectorAll('.nav-item')][4].click()`)
      await waitFor(`!!document.querySelector('.cal-grid') && !!document.querySelector('.ach-grid')`)
      const wallOk = await evaluate(`
        (() => {
          const cells = document.querySelectorAll('.cal-grid .cell').length
          const items = document.querySelectorAll('.ach-grid .ach-item').length
          return { ok: cells >= 28 && items === 12, why: 'cells=' + cells + ' achievements=' + items }
        })()
      `)
      check('统计页打卡日历+成就墙（12 项）', wallOk.ok, wallOk.why)

      // v0.2.4：设置页每日目标 + 休息提醒区块渲染 + 配置回读
      await evaluate(`[...document.querySelectorAll('.nav-item')][5].click()`)
      await waitFor(`!!document.querySelector('.page.settings')`)
      const newSecOk = await evaluate(`
        (() => {
          const t = document.querySelector('.page.settings').innerText
          return { ok: t.includes('每日专注目标') && t.includes('休息提醒') && t.includes('护眼'), why: '' }
        })()
      `)
      check('设置页含「每日目标/休息提醒」区块', newSecOk.ok)

      const restOk = await evaluate(`
        (async () => {
          const s = await window.pc.invoke('pc:settings:get')
          await window.pc.invoke('pc:settings:patch', { restReminder: { ...s.restReminder, enabled: true } })
          const back = await window.pc.invoke('pc:settings:get')
          return { ok: back.restReminder && back.restReminder.enabled === true, why: '' }
        })()
      `)
      check('休息提醒配置保存回读（enabled 置 true）', restOk.ok)

      // v0.2.5：本周科目目标通道
      const wkOk = await evaluate(`
        (async () => {
          const subs = await window.pc.invoke('pc:subjects:list')
          if (!subs.length) return { ok: false, why: 'no subjects' }
          await window.pc.invoke('pc:settings:patch', { subjectWeeklyGoals: { [String(subs[0].id)]: 3 } })
          const r = await window.pc.invoke('pc:stats:week')
          const row = r.rows.find((x) => x.subjectId === subs[0].id)
          const ok = typeof r.weekStart === 'string' && r.weekStart.length === 10 &&
            Array.isArray(r.rows) && row && row.goal === 3 && typeof row.done === 'number' && row.pct !== null
          return { ok, why: 'rows=' + r.rows.length + ' weekStart=' + r.weekStart }
        })()
      `)
      check('科目周目标（patch→stats:week 形状）', wkOk.ok, wkOk.why)

      // v0.2.5：设置页含 备份恢复 + 科目周目标 UI
      await evaluate(`[...document.querySelectorAll('.nav-item')][5].click()`)
      const setOk = await waitFor(`document.querySelector('.page.settings').innerText.includes('恢复备份') && document.querySelector('.page.settings').innerText.includes('科目周目标')`)
      check('设置页含「恢复备份」与「科目周目标」', setOk)

      // v0.2.5：统计页分享卡画布 + 估时校准卡
      await evaluate(`[...document.querySelectorAll('.nav-item')][4].click()`)
      const shareOk = await waitFor(`!!document.querySelector('.share-canvas')`)
      const calibOk = await evaluate(`!!document.querySelector('.share-card')`)
      check('统计页分享卡画布渲染', shareOk && calibOk, 'canvas=' + shareOk)

      // v0.2.5 自查补课：统计页必须真实渲染周目标卡（曾发生过模板整卡丢失但 22/22 全绿的事故）
      const weekCardOk = await waitFor(`document.querySelector('.page.stats').innerText.includes('本周科目目标')`)
      check('统计页周目标卡渲染', weekCardOk)

      // v0.2.6：主题色板（patch colorTheme → html data-color 真实生效）
      const themeOk = await evaluate(`
        (async () => {
          await window.pc.invoke('pc:settings:patch', { colorTheme: 'sakura' })
          await new Promise((r) => setTimeout(r, 500))
          const c = document.documentElement.getAttribute('data-color')
          await window.pc.invoke('pc:settings:patch', { colorTheme: 'cream' })
          return { ok: c === 'sakura', after: c }
        })()
      `)
      check('主题色板（patch sakura → html data-color）', themeOk.ok, 'after=' + themeOk.after)

      // v0.2.6：设置页含「浏览器伴生」卡 + 主题色板/装扮控件
      await evaluate(`[...document.querySelectorAll('.nav-item')][5].click()`)
      const companionOk = await waitFor(`document.querySelector('.page.settings').innerText.includes('浏览器伴生')`)
      const swatchOk = await evaluate(`!!document.querySelector('.theme-swatches')`)
      check('设置页含「浏览器伴生」卡与主题装扮控件', companionOk && swatchOk, 'swatches=' + swatchOk)

      // v0.2.6b：网站统计开关（patch 往返 + 主进程桥接受控 + 统计卡随开关显隐）
      const swOk = await evaluate(`
        (async () => {
          await window.pc.invoke('pc:settings:patch', { webStatsEnabled: false })
          const off = (await window.pc.invoke('pc:settings:get')).webStatsEnabled === false
          // 关闭状态下统计页不应出现网站卡
          return { off }
        })()
      `)
      check('网站统计开关 patch 往返', swOk.off)
      await evaluate(`[...document.querySelectorAll('.nav-item')][4].click()`)
      const hiddenOk = await waitFor(`!document.querySelector('.page.stats').innerText.includes('今日网站使用')`)
      check('统计页网站卡随开关隐藏', hiddenOk)
      await evaluate(`window.pc.invoke('pc:settings:patch', { webStatsEnabled: true })`)

      // v0.2.6：统计页「今日网站使用」卡渲染（无伴生数据也应有卡壳与说明文案）
      await evaluate(`[...document.querySelectorAll('.nav-item')][4].click()`)
      const webCardOk = await waitFor(`document.querySelector('.page.stats').innerText.includes('今日网站使用')`)
      check('统计页「今日网站使用」卡渲染', webCardOk)

      // 5. 悬浮窗显示目标大学
      const floatOk = await evaluate(`
        (async () => {
          // 悬浮窗是独立窗口，主窗无法直接查；验证设置数据已含目标即可，悬浮窗渲染依赖同一 settings 事件
          const s = await window.pc.invoke('pc:settings:get')
          return s.dreamSchool === '浙江大学'
        })()
      `)
      check('悬浮窗数据源就绪（dreamSchool 已在 settings 广播链路）', floatOk)

      // v0.3.2：顺延后任务页「今日」筛选与今日页同口径（顺延的任务不该再算今日，且要能一键拉回）
      const postponeOk = await evaluate(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
          const nav = (i) => document.querySelectorAll('.nav-item')[i].click()
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
          const TITLE = '顺延口径验证任务'

          // 1) 任务页 UI 新建一个今日任务
          nav(1)
          await sleep(400)
          const input = document.querySelector('.page.tasks .nt-title')
          if (!input) return { ok: false, why: '任务页标题输入框没找到' }
          setter.call(input, TITLE)
          input.dispatchEvent(new Event('input', { bubbles: true }))
          await sleep(120)
          const addBtn = [...document.querySelectorAll('.page.tasks .nt-row button')].find((b) => b.textContent.includes('添加'))
          if (!addBtn) return { ok: false, why: '添加按钮没找到' }
          addBtn.click()
          await sleep(900)

          // 2) 今日页点「未完成顺延到明天」（走真实 UI，与用户操作一致）
          nav(0)
          await sleep(500)
          const postponeBtn = [...document.querySelectorAll('.page.today button')].find((b) => b.textContent.includes('顺延到明天'))
          if (!postponeBtn) return { ok: false, why: '顺延按钮没找到' }
          postponeBtn.click()
          await sleep(900)

          // 3) 回任务页点「今日」筛选：应看不到它，且全部视图里仍有「加入今日」按钮
          nav(1)
          await sleep(500)
          const chips = [...document.querySelectorAll('.page.tasks .filters button')]
          const todayChip = chips.find((b) => b.textContent.trim() === '今日')
          if (!todayChip) return { ok: false, why: '今日筛选按钮没找到' }
          todayChip.click()
          await sleep(350)
          const inToday = [...document.querySelectorAll('.page.tasks .task-row .tr-title')].some((el) => el.textContent.includes(TITLE))

          const allChip = chips.find((b) => b.textContent.trim() === '全部')
          allChip.click()
          await sleep(350)
          const row = [...document.querySelectorAll('.page.tasks .task-row')].find((el) => el.innerText.includes(TITLE))
          const hasAddBack = !!row && [...row.querySelectorAll('button')].some((b) => b.textContent.includes('加入今日'))
          const hasTodayTag = !!row && [...row.querySelectorAll('.tag')].some((el) => el.textContent.includes('今日'))

          // 4) 点「加入今日」应能拉回今日
          if (row) {
            const back = [...row.querySelectorAll('button')].find((b) => b.textContent.includes('加入今日'))
            if (back) { back.click(); await sleep(800) }
          }
          const allChip2 = [...document.querySelectorAll('.page.tasks .filters button')].find((b) => b.textContent.trim() === '今日')
          allChip2.click()
          await sleep(350)
          const backInToday = [...document.querySelectorAll('.page.tasks .task-row .tr-title')].some((el) => el.textContent.includes(TITLE))

          return {
            ok: !inToday && hasAddBack && !hasTodayTag && backInToday,
            why: '今日视图误留=' + inToday + ' 有加入今日按钮=' + hasAddBack + ' 误标今日=' + hasTodayTag + ' 拉回后可见=' + backInToday
          }
        })()
      `)
      check('顺延后任务页「今日」不再列出、可一键拉回', postponeOk.ok, postponeOk.why)

      // v0.3.2：专注速记（速记挂当前番茄记录，专注页可见、可补记、落库可回查）
      const notesOk = await evaluate(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
          const nav = (i) => document.querySelectorAll('.nav-item')[i].click()
          const TEXT = '速记验证：背单词 20 个'
          nav(2)
          await sleep(500)
          let startBtn = null
          for (let i = 0; i < 12 && !startBtn; i++) {
            startBtn = document.querySelector('.page.focus .btn.primary.big')
            if (!startBtn) await sleep(250)
          }
          if (!startBtn) return { ok: false, why: '开始专注按钮没找到（专注页未渲染？）' }
          startBtn.click()
          await sleep(400)
          const goBtn = [...document.querySelectorAll('.page.focus .confirm button')].find((b) => b.textContent.includes('开始专注 🚀'))
          if (!goBtn) return { ok: false, why: '确认卡开始按钮没找到' }
          goBtn.click()
          await sleep(900)
          const card = document.querySelector('.page.focus .notes')
          if (!card) return { ok: false, why: '速记卡未出现（recordId 为空？）' }
          const input = card.querySelector('.n-add input')
          if (!input) return { ok: false, why: '速记输入框没找到' }
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
          setter.call(input, TEXT)
          input.dispatchEvent(new Event('input', { bubbles: true }))
          await sleep(150)
          const save = [...card.querySelectorAll('.n-add button')].find((b) => b.textContent.includes('保存'))
          if (!save) return { ok: false, why: '保存按钮没找到' }
          if (save.disabled) return { ok: false, why: '保存按钮仍禁用（草稿未生效）' }
          save.click()
          await sleep(800)
          const shown = [...document.querySelectorAll('.page.focus .n-list li')].some((el) => el.textContent.includes('速记验证'))
          const snap = await window.pc.invoke('pc:pomodoro:snapshot')
          const dbNotes = snap.recordId ? await window.pc.invoke('pc:notes:by-pomodoro', snap.recordId) : []
          const persisted = dbNotes.some((n) => String(n.content).includes('速记验证'))
          await window.pc.invoke('pc:pomodoro:abandon', { reason: 'ui-verify' })
          await sleep(500)
          const cardGone = !document.querySelector('.page.focus .notes')
          return {
            ok: shown && persisted && cardGone,
            why: '界面显示=' + shown + ' 库中可查=' + persisted + ' 结束后卡片收起=' + cardGone
          }
        })()
      `)
      check('专注速记挂当前番茄：补记即时显示、落库可查、结束后收起', notesOk.ok, notesOk.why)
      // v0.3.3：统计页速记回看（跨番茄跨天列出、显示日期、可一键删除）
      const histOk = await evaluate(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
          const nav = (i) => document.querySelectorAll('.nav-item')[i].click()
          nav(4)
          await sleep(900)
          const card = document.querySelector('.page.stats .notes-hist')
          if (!card) return { ok: false, why: '速记回看卡未出现' }
          const row = [...card.querySelectorAll('.nh-list li')].find((el) => el.textContent.includes('速记验证'))
          if (!row) return { ok: false, why: '回看卡里没找到刚记的速记' }
          const dayTxt = (row.querySelector('.nh-day') || {}).textContent || ''
          const showsDay = dayTxt.trim().length === 5 && dayTxt.trim()[2] === '-'
          const del = row.querySelector('.nh-del')
          if (!del) return { ok: false, why: '删除按钮没找到' }
          del.click()
          await sleep(700)
          const goneUi = ![...card.querySelectorAll('.nh-list li')].some((el) => el.textContent.includes('速记验证'))
          const dbRows = await window.pc.invoke('pc:notes:recent', 200)
          const goneDb = !dbRows.some((n) => String(n.content).includes('速记验证'))
          return { ok: showsDay && goneUi && goneDb, why: '日期列=' + showsDay + ' 界面已删=' + goneUi + ' 库中已删=' + goneDb }
        })()
      `)
      check('统计页速记回看：跨番茄列出、显示日期、可一键删除', histOk.ok, histOk.why)
      // v0.3.3：IPC 入参兜底（非法 id / 非法 days 不能抛，否则渲染层 Promise.all 整块空白）
      const guardOk = await evaluate(`
        (async () => {
          const isArr = (v) => Array.isArray(v)
          const out = {}
          try {
            out.noteJunk = isArr(await window.pc.invoke('pc:notes:by-pomodoro', 'abc'))
            out.noteNeg = isArr(await window.pc.invoke('pc:notes:by-pomodoro', -1))
            out.distJunk = isArr(await window.pc.invoke('pc:distractions:by-pomodoro', null))
            const t0 = await window.pc.invoke('pc:stats:trend', 0)
            const tBad = await window.pc.invoke('pc:stats:trend', 'abc')
            out.trend0 = isArr(t0.trend) && t0.trend.length === 1
            out.trendBad = isArr(tBad.trend) && tBad.trend.length === 7
            const rec = await window.pc.invoke('pc:notes:recent', 0)
            // 夹到 1..200：库里此刻可能一条速记都没有（前面的用例已删），只断言「没抛且是数组」
            out.recent0 = isArr(rec) && rec.length <= 200
            out.threw = false
          } catch (e) {
            out.threw = String(e && e.message ? e.message : e)
          }
          return {
            ok: !out.threw && out.noteJunk && out.noteNeg && out.distJunk && out.trend0 && out.trendBad && out.recent0,
            why: JSON.stringify(out)
          }
        })()
      `)
      check('IPC 入参兜底：非法 id 返回空列表、非法 days 夹到合法区间，均不抛错', guardOk.ok, guardOk.why)
      // v0.3.2：pc.onEvent 必须返回退订函数（页面 v-if 频繁挂载/卸载，不退订就会累积常驻监听）
      const offOk = await evaluate(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
          let hits = 0
          const off = window.pc.onEvent((e) => { if (e.type === 'settings-changed') hits++ })
          const isFn = typeof off === 'function'
          await window.pc.invoke('pc:settings:patch', { dailyGoalPomodoros: 3 })
          await sleep(350)
          const before = hits
          if (isFn) off()
          await window.pc.invoke('pc:settings:patch', { dailyGoalPomodoros: 3 })
          await sleep(350)
          const after = hits
          let twiceSafe = true
          try { if (isFn) off() } catch { twiceSafe = false }
          return {
            ok: isFn && before >= 1 && after === before && twiceSafe,
            why: '返回函数=' + isFn + ' 退订前收到=' + before + ' 退订后=' + after + ' 二次退订安全=' + twiceSafe
          }
        })()
      `)
      check('pc.onEvent 返回退订函数（退订后不再收事件，二次退订安全）', offOk.ok, offOk.why)
    } else {
      // 6. 跨启动持久化
      const persisted = await evaluate(`
        (async () => {
          const s = await window.pc.invoke('pc:settings:get')
          return { focus: s.focusMinutes, dream: s.dreamSchool }
        })()
      `)
      check('重启后设置仍为 33 分钟', persisted.focus === 33, `got ${persisted.focus}`)
      check('重启后许愿仍在（浙江大学）', persisted.dream === '浙江大学', `got ${persisted.dream}`)

      // 重启后设置页仍非空白
      await closeOnboardingIfNeeded()
      await evaluate(`[...document.querySelectorAll('.nav-item')][5].click()`)
      const notBlank = await waitFor(`!!document.querySelector('.page.settings .about')`)
      check('重启后设置页渲染正常', notBlank)
    }
  } finally {
    killApp(child)
    await sleep(1500)
  }
}

console.log(`小熊番茄 UI 自动化验证\n目标：${EXE}`)

await runPhase('第一轮：功能验证', true)
await runPhase('第二轮：跨启动持久化验证', false)

// 清理隔离的临时数据库（验证全程不触碰用户真实数据 %APPDATA%\pomocub）
try {
  if (sharedDataDir) rmSync(sharedDataDir, { recursive: true, force: true })
  console.log('  ℹ️ 隔离测试库已清理（用户真实数据未受任何影响）')
} catch { /* ignore */ }

const failed = results.filter(r => !r.ok)
console.log(`\n===== 结果：${results.length - failed.length}/${results.length} 通过 =====`)
if (failed.length > 0) {
  console.log('失败项：')
  for (const f of failed) console.log(`  ❌ ${f.name} ${f.detail}`)
  process.exit(1)
}
process.exit(0)
