<template>
  <div class="page bear">
    <div class="card hero">
      <BearAvatar :mood="store.bearMood" :size="150" />
      <div class="hero-text">
        <h2>{{ greeting }}</h2>
        <p class="bear-say">{{ bearSay }}</p>
        <div class="badges">
          <span class="tag">🍅 累计 {{ totalPomodoros }} 个番茄</span>
          <span class="tag">🔥 连续 {{ streak }} 天</span>
          <span class="tag">🛡️ 今日拦截 {{ intercepted }} 次诱惑</span>
        </div>
      </div>
    </div>

    <div class="grid">
      <div class="card wish">
        <h3>🎯 高考许愿墙</h3>
        <div v-if="store.settings.dreamSchool" class="wish-current">
          <span>墙上现在贴着：</span>
          <b>🎯 {{ store.settings.dreamSchool }}</b>
          <span class="hint">（输入新目标可随时更换）</span>
        </div>
        <p class="hint" v-else>写下目标，小熊帮你贴在书桌前的墙上（同步显示在悬浮窗与今日页）。</p>
        <input
          v-model="dream"
          :placeholder="store.settings.dreamSchool || '我的目标大学是…'"
          @keydown.enter="saveWish"
        />
        <button class="btn primary" @click="saveWish">贴上墙 ✨</button>
      </div>

      <div class="card milestone">
        <h3>🏅 成长里程碑</h3>
        <div class="ms" v-for="m in milestones" :key="m.label">
          <span>{{ totalPomodoros >= m.n ? '✅' : '⬜' }}</span>
          <b>{{ m.label }}</b>
          <div class="ms-bar"><i :style="{ width: Math.min(100, (totalPomodoros / m.n) * 100) + '%' }"></i></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAppStore } from '../stores/app'
import { api } from '../api'
import BearAvatar from '../components/BearAvatar.vue'
import { computeStreak } from '../../../shared/badges'
import { localDayKey } from '../../../shared/types'

const store = useAppStore()
const dream = ref('')
const intercepted = ref(0)
const streak = ref(1)
const totalPomodoros = ref(0)

const milestones = [
  { n: 10, label: '初来乍到 · 完成 10 个番茄' },
  { n: 50, label: '渐入佳境 · 完成 50 个番茄' },
  { n: 100, label: '百日同行 · 完成 100 个番茄' },
  { n: 500, label: '熊王驾到 · 完成 500 个番茄' }
]

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '这么晚了还在学，注意身体呀 🌙'
  if (h < 12) return '早上好，今天也要一起加油！☀️'
  if (h < 18) return '下午好，午后的专注最珍贵 🌤'
  return '晚上好，晚自习时间到啦 🌇'
})

const bearSay = computed(() => {
  const st = store.snapshot?.state
  if (st === 'focusing') return '我在陪你一起专注，别理窗外的诱惑～'
  if (st === 'break' || st === 'long-break') return '休息也是学习的一部分，喝口水吧！'
  if (store.todayTasks.every((t) => t.status === 'done') && store.todayTasks.length > 0) return '今天的计划全部完成，你太棒了！🎉'
  return '准备好了吗？挑一个任务，我们开始！'
})

async function saveWish(): Promise<void> {
  const v = dream.value.trim()
  if (!v) return
  await store.patchSettings({ dreamSchool: v })
  dream.value = ''
  store.say('cheer', `「${v}」已贴上墙，悬浮窗和今日页都能看到，小熊陪你一起奔向它！`)
}

onMounted(async () => {
  const [today, personalRec] = await Promise.all([api.statsToday(), api.statsPersonal()])
  intercepted.value = today.intercepted
  // 回归修复:此前错把「今日完成数」当「累计总数」赋值(personalRec 被丢弃),
  // 里程碑每天清零。statsPersonal 现在聚合返回全历史 totalPomodoros。
  totalPomodoros.value = personalRec.totalPomodoros
  // 连续天数与统计页同口径：今天没打卡从昨天起算（computeStreak 共享实现）
  const tr = await api.statsTrend(14)
  const checked = new Set(tr.trend.filter((d) => d.count > 0).map((d) => d.dayKey))
  streak.value = computeStreak(checked, localDayKey())
})
</script>

<style scoped>
.bear {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.hero {
  display: flex;
  align-items: center;
  gap: 26px;
  padding: 26px;
}

.hero-text h2 {
  font-size: 20px;
  margin-bottom: 6px;
}

.bear-say {
  font-size: 14px;
  color: var(--text-2);
  margin-bottom: 12px;
}

.badges {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.grid {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 14px;
}

.wish {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wish-current {
  background: var(--primary-soft);
  border-radius: 12px;
  padding: 10px 14px;
  font-size: 13px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.wish-current b {
  font-size: 15px;
  color: var(--primary);
}

.wish h3,
.milestone h3 {
  font-size: 15px;
  margin-bottom: 6px;
}

.hint {
  font-size: 12px;
  color: var(--text-2);
}

.wish input {
  padding: 10px 12px;
}

.milestone .ms {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  font-size: 13px;
}

.ms b {
  width: 220px;
}

.ms-bar {
  flex: 1;
  height: 7px;
  background: var(--bg-soft);
  border-radius: 6px;
  overflow: hidden;
}

.ms-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--accent), var(--primary));
  border-radius: 6px;
  transition: width 0.4s;
}
</style>
