<template>
  <div class="onb-mask">
    <div class="onb card">
      <div class="onb-head">
        <BearAvatar mood="cheer" :size="56" />
        <div>
          <h2>{{ isRerun ? '重新配置' : '你好，我是小熊！🐻' }}</h2>
          <p>{{ steps[step].tip }}</p>
        </div>
      </div>

      <div class="steps">
        <span v-for="(s, i) in steps" :key="s.title" class="step" :class="{ on: i === step, done: i < step }">
          {{ i + 1 }}. {{ s.title }}
        </span>
      </div>

      <!-- 步骤 1：高考信息 -->
      <section v-if="step === 0" class="body">
        <label>高考/目标日期 <input type="date" v-model="gaokaoDate" /></label>
        <label>目标大学（选填，小熊帮你贴在墙上）<input v-model="dreamSchool" placeholder="比如：浙江大学" /></label>
      </section>

      <!-- 步骤 2：选科（浙江 7 选 3 等） -->
      <section v-else-if="step === 1" class="body">
        <p class="hint">语数外固定，再选三门（浙江 7 选 3；其他省份按实际选）：</p>
        <div class="subject-grid">
          <span v-for="s in baseSubjects" :key="s.name" class="subj fixed" :style="{ background: s.color + '22', color: s.color }">
            {{ s.name }}
          </span>
          <button
            v-for="s in electiveSubjects"
            :key="s.name"
            class="subj pick"
            :class="{ sel: selected.includes(s.name) }"
            :style="selected.includes(s.name) ? { background: s.color, borderColor: s.color, color: '#fff' } : { color: s.color, borderColor: s.color + '66' }"
            @click="toggleSubject(s.name)"
          >
            {{ s.name }}
          </button>
        </div>
        <div class="preset-row">
          <span class="hint">快捷：</span>
          <button v-for="p in presets" :key="p.label" class="btn small" @click="selected = [...p.subjects]">
            {{ p.label }}
          </button>
        </div>
        <p class="hint small">
          已选 {{ selected.length }}/3 门{{ selected.length !== 3 ? '（尽量选满 3 门，统计更好用）' : ' ✓' }}
          <template v-if="isRerun">；已有科目保留，取消勾选的不会删除（可在任务页管理）</template>
        </p>
      </section>

      <!-- 步骤 3：软件名单 -->
      <section v-else-if="step === 2" class="body">
        <p class="hint">小熊会拦住「玩物」，放行「学习工具」：</p>
        <div class="list-preview">
          <div class="lp">
            <b>✅ 放行</b>
            <span>钉钉 · 腾讯会议 · Office · 词典 · 计算器…</span>
          </div>
          <div class="lp">
            <b>⛔ 拦截</b>
            <span>Steam · WeGame · B站客户端 · 爱奇艺 · 抖音…</span>
          </div>
        </div>
        <label class="row">
          浏览器用来做什么？
          <select v-model="browserChoice">
            <option value="neutral">查资料学习（暂不拦截）</option>
            <option value="black">专注时也想拦住它</option>
          </select>
        </label>
        <p class="hint small">名单都可以在设置页随时修改。</p>
      </section>

      <!-- 步骤 4：档位 + 能力声明 -->
      <section v-else class="body">
        <div class="combo">
          <button :class="{ sel: guard === 'gentle' }" @click="guard = 'gentle'">
            🧸 温和模式<br /><small>切到黑名单软件时小熊提醒并记录</small>
          </button>
          <button :class="{ sel: guard === 'strict' }" @click="guard = 'strict'">
            🛡️ 学霸强拦截<br /><small>专注期仅白名单软件可用，其余全屏遮挡</small>
          </button>
        </div>
        <div class="decl">
          <b>🤝 拦截能力声明（诚实告知）</b>
          <p>Windows 桌面无法被真正「锁死」（任务管理器等系统手段始终存在）。小熊的做法是：<b>挡屏提醒 + 冷静确认 + 如实记录</b>，帮助你自律，而不是监工。所有监测数据只保存在这台电脑上。</p>
        </div>
      </section>

      <div class="onb-foot">
        <button class="btn ghost" v-if="step > 0" @click="step--">上一步</button>
        <span class="spacer"></span>
        <button v-if="!isRerun" class="btn ghost" @click="finish(true)">跳过向导</button>
        <button class="btn primary" @click="step === 3 ? finish(false) : step++">
          {{ step === 3 ? (isRerun ? '保存配置' : '完成，开始使用！') : '下一步' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { api } from '../api'
import { useAppStore } from '../stores/app'
import {
  BASE_SUBJECTS,
  ELECTIVE_SUBJECTS,
  SUBJECT_PRESETS
} from '../../../shared/types'
import BearAvatar from './BearAvatar.vue'

const emit = defineEmits<{ done: [] }>()
const store = useAppStore()

const steps = [
  { title: '高考信息', tip: '告诉我你的目标，我们一起倒计时！' },
  { title: '选科', tip: '浙江 7 选 3，自由组合你的科目。' },
  { title: '软件名单', tip: '电脑既要学习又要防玩，我来帮你区分。' },
  { title: '防分心档位', tip: '选一个适合现在的你的档位，随时可换。' }
]

const step = ref(0)
const gaokaoDate = ref(store.settings.gaokaoDate)
const dreamSchool = ref('')
const browserChoice = ref<'neutral' | 'black'>('neutral')
const guard = ref<'gentle' | 'strict'>(store.settings.guardMode)
const selected = ref<string[]>(['物理', '化学', '技术'])
const existingSubjects = ref<string[]>([])
const isRerun = ref(false)

const baseSubjects = BASE_SUBJECTS
const electiveSubjects = ELECTIVE_SUBJECTS
const presets = SUBJECT_PRESETS

onMounted(async () => {
  // 重跑向导：用已有科目初始化勾选，不重复创建
  const subjects = await api.listSubjects()
  if (subjects.length > 0) {
    isRerun.value = true
    existingSubjects.value = subjects.map((s) => s.name)
    const electives = subjects
      .map((s) => s.name)
      .filter((n) => ELECTIVE_SUBJECTS.some((e) => e.name === n))
    selected.value = electives.length > 0 ? electives : selected.value
    dreamSchool.value = store.settings.dreamSchool
  }
})

function toggleSubject(name: string): void {
  const i = selected.value.indexOf(name)
  if (i >= 0) selected.value.splice(i, 1)
  else if (selected.value.length < 3) selected.value.push(name)
  else store.say('info', '最多选 3 门哦，先取消一门吧')
}

async function finish(skipped: boolean): Promise<void> {
  try {
    if (!skipped) {
      // 增量创建：语数外 + 勾选中尚不存在的科目
      const wanted = ['语文', '数学', '英语', ...selected.value]
      for (const name of wanted) {
        if (existingSubjects.value.includes(name)) continue
        const color =
          BASE_SUBJECTS.find((s) => s.name === name)?.color ??
          ELECTIVE_SUBJECTS.find((s) => s.name === name)?.color ??
          '#999'
        await api.createSubject(name, color)
      }
      // 浏览器名单选择
      if (browserChoice.value === 'black') {
        const list = ['msedge.exe', 'chrome.exe', 'firefox.exe', '360se.exe', 'qqbrowser.exe']
        for (const p of list) await api.editList('blacklist', p)
      }
      await api.patchSettings({
        onboardingDone: true,
        gaokaoDate: gaokaoDate.value,
        dreamSchool: dreamSchool.value,
        guardMode: guard.value
      })
    } else {
      await api.patchSettings({ onboardingDone: true })
    }
  } finally {
    emit('done')
  }
}
</script>

<style scoped>
.onb-mask {
  position: fixed;
  inset: 0;
  background: rgba(60, 44, 32, 0.35);
  backdrop-filter: blur(3px);
  z-index: 500;
  display: flex;
  align-items: center;
  justify-content: center;
}

.onb {
  width: 580px;
  max-width: 92vw;
  padding: 24px;
}

.onb-head {
  display: flex;
  gap: 14px;
  align-items: center;
  margin-bottom: 14px;
}

.onb-head h2 {
  font-size: 18px;
  margin-bottom: 4px;
}

.onb-head p {
  font-size: 13px;
  color: var(--text-2);
}

.steps {
  display: flex;
  gap: 6px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.step {
  font-size: 11px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--bg-soft);
  color: var(--text-2);
}

.step.on {
  background: var(--primary);
  color: #fff;
}

.step.done {
  background: var(--primary-soft);
  color: var(--primary);
}

.body {
  min-height: 190px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.body label {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.hint {
  font-size: 13px;
  color: var(--text-2);
}

.hint.small {
  font-size: 12px;
}

/* 选科 */
.subject-grid {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.subj {
  border-radius: 12px;
  padding: 9px 16px;
  font-size: 14px;
  font-weight: 700;
}

.subj.fixed {
  opacity: 0.75;
}

.subj.pick {
  border: 1.5px solid;
  background: var(--card-2);
  transition: all 0.15s;
}

.subj.pick:hover {
  transform: translateY(-1px);
}

.subj.pick.sel {
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
}

.preset-row {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}

.list-preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lp {
  font-size: 12px;
  background: var(--card-2);
  border-radius: 10px;
  padding: 8px 12px;
}

.lp b {
  margin-right: 8px;
}

.row {
  justify-content: space-between;
}

.combo {
  display: flex;
  gap: 10px;
}

.combo button {
  flex: 1;
  padding: 12px;
  border-radius: 12px;
  border: 1.5px solid var(--border);
  background: var(--card-2);
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
}

.combo button.sel {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.combo small {
  color: var(--text-2);
  font-size: 11px;
}

.decl {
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

.onb-foot {
  display: flex;
  align-items: center;
  margin-top: 16px;
}

.spacer {
  flex: 1;
}
</style>
