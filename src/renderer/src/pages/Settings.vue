<template>
  <div class="page settings">
    <transition name="fade">
      <div v-if="savedVisible" class="save-tip">✓ 已自动保存</div>
    </transition>
    <!-- 计时 -->
    <section class="card">
      <h3>⏱ 计时</h3>
      <div class="rows">
        <label>专注 <input type="number" min="5" max="180" v-model.number="f.focusMinutes" @change="save" /> 分钟</label>
        <label>短休息 <input type="number" min="1" max="30" v-model.number="f.shortBreakMinutes" @change="save" /> 分钟</label>
        <label>长休息 <input type="number" min="10" max="60" v-model.number="f.longBreakMinutes" @change="save" /> 分钟</label>
        <label>每 <input type="number" min="2" max="8" v-model.number="f.cyclesBeforeLongBreak" @change="save" /> 个番茄后长休</label>
        <label>自律模式
          <select v-model="f.discipline" @change="save">
            <option value="lenient">宽容（可暂停）</option>
            <option value="strict">严格（不可暂停）</option>
          </select>
        </label>
        <label class="chk"><input type="checkbox" v-model="f.autoStartNext" @change="save" />休息结束自动开始下一个番茄</label>
        <label class="chk"><input type="checkbox" v-model="f.soundEnabled" @change="save" />番茄铃声</label>
      </div>
    </section>

    <!-- 防分心 -->
    <section class="card">
      <h3>🛡️ 防分心</h3>
      <div class="rows">
        <label>默认档位
          <select v-model="f.guardMode" @change="save">
            <option value="gentle">🧸 温和（提醒 + 记录）</option>
            <option value="strict">🛡️ 学霸强拦截（仅白名单可用）</option>
          </select>
        </label>
        <label class="chk"><input type="checkbox" v-model="f.monitorEnabled" @change="save" />启用窗口监测（关闭则完全不记录）</label>
        <label class="chk"><input type="checkbox" v-model="f.breakGuardCover" @change="save" />强拦截模式下，休息期也保持拦截</label>
      </div>

      <div class="lists">
        <div class="proc-list" v-for="L in listDefs" :key="L.key">
          <div class="pl-head">
            <b>{{ L.title }}</b>
            <div class="pl-add">
              <input v-model="L.draft" placeholder="进程名 如 wegame.exe" @keydown.enter="add(L.key, L.draft); L.draft = ''" />
              <button class="btn small" @click="add(L.key, L.draft); L.draft = ''">+</button>
            </div>
          </div>
          <div class="pl-items">
            <span v-for="p in f[L.key]" :key="p" class="tag proc">
              {{ p }}
              <i @click="remove(L.key, p)">×</i>
            </span>
            <span v-if="f[L.key].length === 0" class="hint">（空）</span>
          </div>
          <p class="hint">{{ L.tip }}</p>
        </div>
      </div>

      <div class="web-block">
        <label class="chk"><input type="checkbox" v-model="f.webBlockEnabled" @change="save" />🌐 专注时拦截名单内网站（需安装浏览器伴生扩展，温和模式即生效）</label>
        <div class="proc-list">
          <div class="pl-head">
            <b>🚫 网站拦截名单</b>
            <div class="pl-add">
              <input v-model="webDraft" placeholder="域名 如 bilibili.com" @keydown.enter="addDomain" />
              <button class="btn small" @click="addDomain">+</button>
            </div>
          </div>
          <div class="pl-items">
            <span v-for="d in f.webBlocklist" :key="d" class="tag proc">
              {{ d }}
              <i @click="removeDomain(d)">×</i>
            </span>
            <span v-if="f.webBlocklist.length === 0" class="hint">（空）</span>
          </div>
          <p class="hint">填域名即可（自动去掉 https:// 前缀和路径），对它和全部子域名生效。专注中打开会跳到小熊的提醒页，休息时放行。最多 200 条。</p>
        </div>
      </div>

      <div class="fg-test">
        <button class="btn small" @click="pickForeign" :disabled="sampling > 0">📥 拾取刚才的窗口</button>
        <button class="btn small" @click="sampleIn" :disabled="sampling > 0">⏱ {{ sampling > 0 ? sampling + ' 秒后采样…' : '5 秒后采样' }}</button>
        <span v-if="fg" class="tag">{{ fg.processName }}（{{ fg.windowTitle.slice(0, 40) }}）<template v-if="fgAgo"> · {{ fgAgo }}</template></span>
        <span v-else-if="fgEmpty" class="hint">小熊启动后还没捕捉到其他窗口，试试 5 秒倒计时采样</span>
      </div>

      <div class="decl">
        <b>🤝 拦截能力声明</b>
        <p>Windows 无法被真正「锁死」：任务管理器、虚拟桌面等系统手段始终存在。小熊采用「挡屏提醒 + 冷静确认 + 如实记录」帮助自律，不做虚假承诺。<b>所有窗口监测仅记录进程名与时间，不截屏、不记录输入、不联网上传。</b></p>
      </div>
    </section>

    <!-- 高考 -->
    <section class="card">
      <h3>🎓 高考</h3>
      <div class="rows">
        <label>高考日期 <input type="date" v-model="f.gaokaoDate" /></label>
        <label>目标大学 <input v-model="f.dreamSchool" placeholder="选填" /></label>
        <label>自定义考试名 <input v-model="f.extraExamName" placeholder="如：浙江首考" /></label>
        <label>考试日期 <input type="date" v-model="f.extraExamDate" /></label>
        <p class="hint" v-if="f.extraExamName || f.extraExamDate">填好后，今日页会在高考倒计时旁边再显示一块「距离该考试还有 N 天」。</p>
      </div>
    </section>

    <!-- 艾宾浩斯复习 -->
    <section class="card">
      <h3>🔁 艾宾浩斯复习</h3>
      <div class="rows">
        <label class="chk"><input type="checkbox" v-model="f.ebbinghausEnabled" @change="save" />完成任务后按遗忘曲线自动安排复习</label>
        <p class="hint">开启后每完成一个任务，「今天」页会出现复习卡：第 1、2、4、7、15 天各提醒一次；点「记住了」进入下一阶段，五阶段走完自动毕业。</p>
      </div>
    </section>

    <!-- 关于 -->
    <section class="card">
      <h3>🌙 就寝锁</h3>
      <p class="hint">到点后全屏轻提醒「该睡觉了」，可以贪睡几次。小熊不会锁你的电脑，只负责提醒。</p>
      <label class="check"><input type="checkbox" v-model="sgEnabled" @change="saveSleep" /> 启用就寝锁</label>
      <div class="rows">
        <label>开始 <input type="time" v-model="sgStart" @change="saveSleep" /></label>
        <label>结束 <input type="time" v-model="sgEnd" @change="saveSleep" /></label>
      </div>
    </section>

    <section class="card">
      <h3>🔐 自律密码</h3>
      <p class="hint">给自己设一把小锁：想放弃番茄时需要先输密码。防的是三分钟的冲动，不是你。</p>
      <template v-if="!hasPw">
        <div class="rows">
          <label>新密码 <input type="password" v-model="pw1" placeholder="至少 4 位" /></label>
          <label>再输一次 <input type="password" v-model="pw2" /></label>
        </div>
        <button class="btn" :disabled="pw1.length < 4 || pw1 !== pw2" @click="setPw">🔒 设定密码</button>
      </template>
      <template v-else>
        <p>✅ 已设定。想放弃时，小熊会先要密码。</p>
        <label>输入当前密码解除 <input type="password" v-model="pwOld" /></label>
        <button class="btn" @click="clearPw">解除密码</button>
      </template>
      <p v-if="pwMsg" class="hint">{{ pwMsg }}</p>
    </section>

    <!-- 目标与休息 -->
    <section class="card">
      <h3>🎯 每日专注目标</h3>
      <p class="hint">每天完成 N 个番茄就算达成目标，今日页有进度条，悬浮窗也会显示 🍅X/N。填 0 关闭。</p>
      <div class="rows">
        <label>每日目标 <input type="number" min="0" max="48" v-model.number="f.dailyGoalPomodoros" @change="normGoal(); save()" /> 个番茄</label>
      </div>
    </section>

    <section class="card">
      <h3>☕ 休息提醒</h3>
      <p class="hint">学久了对眼睛和腰都不好。小熊会按时冒泡泡提醒你，休息中的番茄不会被打扰。</p>
      <label class="chk"><input type="checkbox" v-model="f.restReminder.enabled" @change="save" />启用休息提醒</label>
      <div class="rows">
        <label class="chk"><input type="checkbox" v-model="f.restReminder.eyeEnabled" :disabled="!f.restReminder.enabled" @change="save" />护眼（20-20-20）</label>
        <label>每 <input type="number" min="5" max="120" v-model.number="f.restReminder.eyeIntervalMin" :disabled="!f.restReminder.enabled" @change="normRestNum('eyeIntervalMin'); save()" /> 分钟</label>
      </div>
      <div class="rows">
        <label class="chk"><input type="checkbox" v-model="f.restReminder.waterEnabled" :disabled="!f.restReminder.enabled" @change="save" />喝水</label>
        <label>每 <input type="number" min="10" max="180" v-model.number="f.restReminder.waterIntervalMin" :disabled="!f.restReminder.enabled" @change="normRestNum('waterIntervalMin'); save()" /> 分钟</label>
      </div>
      <div class="rows">
        <label class="chk"><input type="checkbox" v-model="f.restReminder.standEnabled" :disabled="!f.restReminder.enabled" @change="save" />站立活动</label>
        <label>每 <input type="number" min="15" max="240" v-model.number="f.restReminder.standIntervalMin" :disabled="!f.restReminder.enabled" @change="normRestNum('standIntervalMin'); save()" /> 分钟</label>
      </div>
    </section>

    <section class="card about">
      <h3>🐻 关于小熊蕃茄</h3>
      <div class="about-rows">
        <p><b>小熊蕃茄 PomoCub</b> · v{{ pcVersion }}</p>
        <p>作者：蔡骐阳</p>
        <p>授权：🎓 高考生免费试用</p>
        <div class="rows">
          <label class="chk"><input type="checkbox" v-model="f.checkUpdates" />自动检查更新（默认关闭；只查询新版本号，不自动下载安装）</label>
          <div class="sys-actions">
            <button class="btn" :disabled="checking" @click="checkUpdate">🔍 检查更新</button>
            <button v-if="updateUrl" class="btn" @click="openUpdateUrl">⬇️ 获取新版本 {{ updateLatest }}</button>
          </div>
          <p v-if="updateMsg" class="hint">{{ updateMsg }}</p>
        </div>
        <p class="hint">陪伴每一颗在电脑前专心向学的心。所有数据仅保存在本机。</p>
      </div>
    </section>

    <!-- 悬浮窗 -->
    <section class="card">
      <h3>🪟 悬浮窗</h3>
      <div class="rows">
        <label class="chk"><input type="checkbox" v-model="f.floatEnabled" @change="save" />显示悬浮窗（计时/计划双模式）</label>
        <label>透明度 {{ Math.round(f.floatOpacity * 100) }}%
          <input type="range" min="0.3" max="1" step="0.05" v-model.number="f.floatOpacity" @change="save" />
        </label>
        <label class="chk">
          <input type="checkbox" v-model="f.floatClickThrough" @change="save" />
          点击穿透（鼠标移到悬浮窗上即可操作，移开自动恢复穿透；网课不挡课件。也可在托盘菜单开关）
        </label>
      </div>
    </section>

    <!-- 科目周目标 -->
    <section class="card">
      <h3>🎯 科目周目标</h3>
      <p class="hint">给重点科目定个每周番茄数，统计页会显示进度条；0 或留空 = 不设目标。</p>
      <div class="rows" v-if="store.subjects.length">
        <label v-for="sub in store.subjects" :key="sub.id">{{ sub.name }}
          <input
            type="number"
            min="0"
            max="70"
            :value="weeklyGoal(sub.id) || ''"
            placeholder="不设"
            @change="setWeeklyGoal(sub.id, $event)"
          />
        </label>
      </div>
      <p class="hint" v-else>先在任务页添加科目，再回来给它们设每周目标。</p>
    </section>

    <!-- 外观与系统 -->
    <section class="card">
      <h3>🎨 外观与系统</h3>
      <div class="rows">
        <label>主题
          <select v-model="f.theme" @change="save">
            <option value="auto">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色（夜学护眼）</option>
          </select>
        </label>
        <div class="theme-swatches">
          <span class="ts-label">主题色</span>
          <button
            v-for="c in COLOR_THEMES"
            :key="c.id"
            class="swatch"
            :class="{ on: f.colorTheme === c.id }"
            :title="c.name"
            @click="f.colorTheme = c.id"
          >
            <i :style="{ background: c.swatches[0] }"></i><i :style="{ background: c.swatches[1] }"></i>
            <span>{{ c.name }}</span>
          </button>
        </div>
        <div class="theme-swatches">
          <span class="ts-label">悬浮窗装扮</span>
          <button
            v-for="d in FLOAT_DRESSES"
            :key="d.id"
            class="dress"
            :class="{ on: f.floatDress === d.id }"
            @click="f.floatDress = d.id"
          >{{ d.emoji || '🐻' }} {{ d.name }}</button>
        </div>
        <label class="chk"><input type="checkbox" v-model="f.autoLaunch" @change="save" />开机自动启动（驻留托盘）</label>
      </div>
      <div class="sys-actions">
        <button class="btn" @click="rerunOnboarding">🧭 重新运行向导（改选科/名单/档位）</button>
        <button class="btn" @click="exportBackup">📦 导出备份</button>
        <button class="btn" :disabled="importing" @click="importBackup">♻️ 恢复备份</button>
      </div>
      <p class="hint">
        备份是 JSON 文件，含科目/任务/番茄记录/设置全量；恢复会覆盖现有数据（不可撤销，先导出一份再试）。
        数据保存在本机：C:\Users\&#8203;<你>\AppData\Roaming\pomocub\data（便携版与安装版共用）。日志在 logs 目录，可手动查看。
        快捷键（MVP 固定）：Alt+Shift+S 开始/暂停 · Alt+Shift+Q 快速添加 · Alt+Shift+N 速记 · Alt+Shift+M 呼出主界面。
      </p>
    </section>

    <!-- 浏览器伴生（一期：只统计，不拦截） -->
    <section class="card">
      <h3>🌐 浏览器伴生（Beta）</h3>
      <p class="hint">
        装一个小扩展，小熊就能把各网站的浏览时长写进每日日报——只统计、不拦截、不联网上传，无痕模式不计。支持同一台电脑上的 Chrome 与 Edge。
      </p>
      <div class="rows">
        <span>状态：{{ companionLabel }}</span>
        <span>统计开关：<button class="btn small" @click="f.webStatsEnabled = !f.webStatsEnabled">
          {{ f.webStatsEnabled ? '✅ 统计中（点此关闭）' : '⏸ 已关闭（点此开启）' }}</button></span>
      </div>
      <div class="sys-actions">
        <button class="btn" :disabled="companionBusy" @click="companionRegister">🧩 写入浏览器注册（Chrome + Edge）</button>
        <button class="btn" :disabled="companionBusy" @click="companionUnregister">🧹 清理注册</button>
        <button class="btn" @click="companionOpenFolder">📂 打开扩展文件夹</button>
        <button class="btn" @click="companionRefresh">🔄 刷新状态</button>
      </div>
      <p class="hint">
        三步上手：①点「写入浏览器注册」②点「打开扩展文件夹」，在浏览器地址栏输入 chrome://extensions（Edge 用 edge://extensions），
        打开「开发者模式」→「加载已解压的扩展程序」选这个文件夹 ③回来点「刷新状态」，显示「已连接」就成功了。
        注册信息只写在本机当前用户的注册表，点「清理注册」即可完全移除。 关闭「统计开关」可随时暂停记录（关闭期间的浏览不留数据）。
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, computed, onMounted, reactive, ref, watch } from 'vue'
import { useAppStore } from '../stores/app'
import { api } from '../api'
import type { AppSettings, ForegroundInfo } from '../../../shared/types'
import { COLOR_THEMES, FLOAT_DRESSES } from '../../../shared/types'
import type { CompanionStatus } from '../../../shared/web-visit'
import { normalizeBlockDomain } from '../../../shared/web-block'

const store = useAppStore()
const fg = ref<ForegroundInfo | null>(null)
const fgAgo = ref('')
const fgEmpty = ref(false)
const sampling = ref(0)
let sampleTimer: ReturnType<typeof setInterval> | null = null
const pcVersion = ref('')
const savedTip = ref(0)
const savedVisible = ref(false)
let tipTimer: ReturnType<typeof setTimeout> | null = null

const f = reactive<AppSettings>({ ...store.settings })

// 主进程设置变化 → 回写本地表单
watch(
  () => store.settings,
  (s) => {
    Object.assign(f, s)
    // 就寝锁三个 ref 不在表单 f 里，导入备份/远端回写后必须同步，否则 saveSleep 会拿旧值覆盖（自查 bug）
    sgEnabled.value = s.sleepGuard?.enabled ?? false
    sgStart.value = s.sleepGuard?.start ?? '22:30'
    sgEnd.value = s.sleepGuard?.end ?? '06:30'
  },
  { deep: false }
)

// 任意修改 → 防抖自动保存（不再依赖 @change；日期控件翻日历会连发 change，必须只走本通道）
let saveTimer: ReturnType<typeof setTimeout> | null = null
watch(
  f,
  () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(async () => {
      // 与当前生效设置一致则跳过（回写触发，避免循环）
      if (JSON.stringify(toRawClone(f)) === JSON.stringify(store.settings)) return
      await store.patchSettings(toRawClone(f))
      savedTip.value = Date.now()
      savedVisible.value = true
      if (tipTimer) clearTimeout(tipTimer)
      tipTimer = setTimeout(() => (savedVisible.value = false), 2000)
    }, 800) // 800ms：盖住原生 date 输入翻日历时的连发 change（每页一改值），停稳才落库
  },
  { deep: true }
)

// 组件卸载时取消挂起的防抖保存：否则离开页面后 timer 仍会用旧表单快照全量覆盖
// settings，把期间其他入口（如小熊页「贴上墙」）刚保存的字段清掉（真实数据丢失 bug）
onBeforeUnmount(() => {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
})

function toRawClone(o: AppSettings): AppSettings {
  return JSON.parse(JSON.stringify(o)) as AppSettings
}

const listDefs = reactive([
  {
    key: 'blacklist' as const,
    title: '⛔ 黑名单（拦）',
    tip: '温和模式切到这些软件会提醒并记录；强拦截模式全屏遮挡。',
    draft: ''
  },
  {
    key: 'whitelist' as const,
    title: '✅ 白名单（放行）',
    tip: '强拦截模式下仅这些软件 + 系统中性进程可用。',
    draft: ''
  },
  {
    key: 'neutral' as const,
    title: '➖ 中性（不监测）',
    tip: '任务栏、输入法、浏览器等。浏览器建议保留中性或移入黑名单。',
    draft: ''
  }
])

async function save(): Promise<void> {
  await store.patchSettings({ ...f })
}

/** 数字输入框兜底：清空/非法输入时 v-model.number 会落成字符串 ''，写库前归一成受控数字 */
function normGoal(): void {
  const n = Number(f.dailyGoalPomodoros)
  f.dailyGoalPomodoros = Number.isFinite(n) ? Math.min(48, Math.max(0, Math.round(n))) : 0
}

function normRestNum(key: 'eyeIntervalMin' | 'waterIntervalMin' | 'standIntervalMin'): void {
  const lo = key === 'eyeIntervalMin' ? 5 : key === 'waterIntervalMin' ? 10 : 15
  const hi = key === 'eyeIntervalMin' ? 120 : key === 'waterIntervalMin' ? 180 : 240
  const n = Number(f.restReminder[key])
  f.restReminder[key] = Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : lo
}

async function add(list: 'blacklist' | 'whitelist' | 'neutral', name: string): Promise<void> {
  const v = name.trim().toLowerCase()
  if (!v) return
  await api.editList(list, v)
  await syncList()
}

async function remove(list: 'blacklist' | 'whitelist' | 'neutral', name: string): Promise<void> {
  await api.editList(list, undefined, name)
  await syncList()
}

async function syncList(): Promise<void> {
  const s = await api.getSettings()
  f.blacklist = s.blacklist
  f.whitelist = s.whitelist
  f.neutral = s.neutral
}

/* 网站拦截名单（域名在 shared/web-block 里归一化：去协议/路径/端口/www） */
const webDraft = ref('')
function addDomain(): void {
  const d = normalizeBlockDomain(webDraft.value)
  webDraft.value = ''
  if (!d) return
  if (!f.webBlocklist.some((x) => x === d)) f.webBlocklist = [...f.webBlocklist, d]
}
function removeDomain(d: string): void {
  f.webBlocklist = f.webBlocklist.filter((x) => x !== d)
}

/** 拾取最近一次监测到的非自身前台窗口（点按钮时你正看着小熊，采自己没意义） */
async function pickForeign(): Promise<void> {
  const r = await api.lastForeign()
  fg.value = r.info
  fgAgo.value = r.at ? agoText(r.at) : ''
  fgEmpty.value = !r.info
}

/** 5 秒倒计时后实时采样：切到目标窗口等着即可 */
function sampleIn(): void {
  sampling.value = 5
  fgEmpty.value = false
  sampleTimer = setInterval(() => {
    sampling.value--
    if (sampling.value <= 0 && sampleTimer) {
      clearInterval(sampleTimer)
      sampleTimer = null
      void testForeground()
    }
  }, 1000)
}

function agoText(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 5) return '刚刚'
  if (s < 60) return s + ' 秒前'
  if (s < 3600) return Math.round(s / 60) + ' 分钟前'
  return Math.round(s / 3600) + ' 小时前'
}

async function testForeground(): Promise<void> {
  fg.value = await api.foregroundNow()
  fgAgo.value = '刚刚采样'
  fgEmpty.value = false
}

async function exportBackup(): Promise<void> {
  const r = await api.backupExport()
  if (r.ok) {
    const c = (r as { counts?: { pomodoros?: number } }).counts
    store.say('cheer', `备份已导出到 ${r.path}${c ? `（${c.pomodoros} 个番茄）` : ''}`)
  }
}

const importing = ref(false)
async function importBackup(): Promise<void> {
  if (importing.value) return
  if (!window.confirm('恢复备份会覆盖现在的科目、任务、番茄记录和设置，且不可撤销。\n建议先「导出备份」留个后路，确定继续吗？')) return
  importing.value = true
  try {
    const r = await api.backupImport()
    if (r.ok && r.counts) {
      store.say('cheer', `恢复完成：${r.counts.pomodoros} 个番茄 · ${r.counts.tasks} 个任务 · ${r.counts.subjects} 个科目`)
      await store.loadAll() // 科目/周目标/快照/设置全量刷新（refreshTasks 不含科目）
    } else if (r.error) {
      store.say('remind', r.error)
    }
  } finally {
    importing.value = false
  }
}

// ---------- 科目周目标 ----------
function weeklyGoal(id: number): number {
  return store.settings.subjectWeeklyGoals?.[String(id)] ?? 0
}
async function setWeeklyGoal(id: number, ev: Event): Promise<void> {
  const raw = (ev.target as HTMLInputElement).value
  const v = Math.max(0, Math.min(70, Math.round(Number(raw) || 0)))
  const goals: Record<string, number> = { ...(store.settings.subjectWeeklyGoals ?? {}) }
  if (v > 0) goals[String(id)] = v
  else delete goals[String(id)]
  await store.patchSettings({ subjectWeeklyGoals: goals }) // 走 store：设置与周目标进度一起刷新
}

// ---------- 就寝锁 ----------
const sgEnabled = ref(store.settings.sleepGuard?.enabled ?? false)
const sgStart = ref(store.settings.sleepGuard?.start ?? '22:30')
const sgEnd = ref(store.settings.sleepGuard?.end ?? '06:30')

async function saveSleep(): Promise<void> {
  store.settings = await api.patchSettings({
    sleepGuard: { enabled: sgEnabled.value, start: sgStart.value || '22:30', end: sgEnd.value || '06:30' }
  })
}

// ---------- 自律密码 ----------
const hasPw = computed(() => !!store.settings.disciplinePasswordHash)
const pw1 = ref('')
const pw2 = ref('')
const pwOld = ref('')
const pwMsg = ref('')

async function setPw(): Promise<void> {
  store.settings = await api.setPassword(pw1.value)
  pwMsg.value = '锁上了 🔒 想放弃时先问问自己还要不要'
  pw1.value = ''
  pw2.value = ''
}

async function clearPw(): Promise<void> {
  const ok = await api.verifyPassword(pwOld.value)
  if (!ok) {
    pwMsg.value = '密码不对，解除失败'
    return
  }
  store.settings = await api.setPassword(null)
  pwMsg.value = '已解除。相信自己，不带锁也能坚持 💪'
  pwOld.value = ''
}

const checking = ref(false)
const updateMsg = ref('')
const updateUrl = ref('')
const updateLatest = ref('')

async function checkUpdate(): Promise<void> {
  checking.value = true
  updateMsg.value = '正在检查…'
  try {
    const r = await api.checkUpdate()
    if (!r.ok) updateMsg.value = '检查失败：' + (r.error ?? '网络不可达') + '（不影响使用）'
    else if (r.hasUpdate) {
      updateMsg.value = '发现新版本 ' + r.latest + '（当前 v' + r.current + '）'
      updateUrl.value = r.url ?? ''
      updateLatest.value = r.latest ?? ''
    } else updateMsg.value = '已是最新版本 v' + r.current + ' ✅'
  } finally {
    checking.value = false
  }
}

async function openUpdateUrl(): Promise<void> {
  const ok = await api.openUpdateUrl(updateUrl.value)
  if (!ok) store.say('info', '链接仅支持打开小熊的 GitHub 发布页')
}

async function rerunOnboarding(): Promise<void> {
  await store.patchSettings({ onboardingDone: false })
}

/* ---------- 浏览器伴生 ---------- */
const companion = ref<CompanionStatus | null>(null)
const companionBusy = ref(false)
const companionLabel = computed(() => {
  const c = companion.value
  if (!c) return '未检测'
  if (c.connected) return '已连接（扩展正在上报）'
  if (c.registeredChrome || c.registeredEdge) return '已写入注册，等浏览器装上扩展并打开网页'
  return '未注册'
})

async function companionRefresh(): Promise<void> {
  try {
    companion.value = await api.companionStatus()
  } catch {
    companion.value = null
  }
}

async function companionRegister(): Promise<void> {
  companionBusy.value = true
  try {
    companion.value = await api.companionRegister()
    store.say('cheer', '已写入注册表，去浏览器加载扩展吧！')
  } catch {
    store.say('info', '注册失败了：检查一下端口是否被占用，或者重启应用再试')
  } finally {
    companionBusy.value = false
  }
}

async function companionUnregister(): Promise<void> {
  companionBusy.value = true
  try {
    companion.value = await api.companionUnregister()
    store.say('info', '已清理浏览器注册')
  } catch {
    store.say('info', '清理失败了：稍后再试一次')
  } finally {
    companionBusy.value = false
  }
}

async function companionOpenFolder(): Promise<void> {
  await api.companionOpenFolder()
}

onMounted(async () => {
  pcVersion.value = await api.getVersion()
  void companionRefresh()
})
</script>

<style scoped>
.settings {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 860px;
  position: relative;
}

.save-tip {
  position: fixed;
  top: 14px;
  right: 18px;
  background: var(--green);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  padding: 5px 14px;
  border-radius: 999px;
  box-shadow: var(--shadow);
  z-index: 200;
}

section h3 {
  font-size: 15px;
  margin-bottom: 12px;
}

.rows {
  display: flex;
  flex-wrap: wrap;
  gap: 14px 26px;
}

.rows label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.rows input[type='number'] {
  width: 64px;
  text-align: center;
}

.rows input[type='range'] {
  width: 140px;
  accent-color: var(--primary);
  padding: 0;
  border: none;
  background: transparent;
}

.chk input {
  accent-color: var(--primary);
}

.about .about-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
}

.about .about-rows p b {
  color: var(--primary);
}

.lists {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 12px;
  margin-top: 14px;
}

.pl-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  margin-bottom: 8px;
}

.pl-add {
  display: flex;
  gap: 4px;
}

.pl-add input {
  width: 128px;
  font-size: 11px;
  padding: 4px 8px;
}

.pl-items {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  min-height: 30px;
  margin-bottom: 6px;
}

.proc i {
  font-style: normal;
  margin-left: 4px;
  cursor: pointer;
  opacity: 0.6;
}

.hint {
  font-size: 11px;
  color: var(--text-2);
  line-height: 1.7;
}

.fg-test {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
}

.decl {
  margin-top: 14px;
  font-size: 12px;
  background: var(--card-2);
  border: 1px dashed var(--border);
  border-radius: 12px;
  padding: 12px;
  line-height: 1.7;
}

.decl b {
  display: block;
  margin-bottom: 4px;
}

.sys-actions {
  margin: 12px 0 8px;
}

.theme-swatches {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ts-label {
  font-size: 12px;
  color: var(--text-2);
  min-width: 76px;
}

.swatch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 2px solid var(--border);
  background: var(--card);
  border-radius: 999px;
  padding: 4px 10px 4px 6px;
  font-size: 12px;
  color: var(--text);
  cursor: pointer;
}

.swatch i {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  display: inline-block;
}

.swatch i + i {
  margin-left: -8px;
}

.swatch.on {
  border-color: var(--primary);
  font-weight: 700;
}

.dress {
  border: 2px solid var(--border);
  background: var(--card);
  border-radius: 999px;
  padding: 4px 12px;
  font-size: 12px;
  color: var(--text);
  cursor: pointer;
}

.dress.on {
  border-color: var(--primary);
  font-weight: 700;
}
</style>
