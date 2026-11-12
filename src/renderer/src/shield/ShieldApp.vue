<template>
  <div class="shield">
    <div class="shield-card">
      <BearAvatar mood="doubt" :size="120" />
      <h1>先回到任务上吧！</h1>
      <p class="detect">小熊发现你想打开 <b>{{ processName }}</b></p>

      <div class="info">
        <div class="row" v-if="snapshot?.taskTitle">
          <span>🎯 当前任务</span><b>{{ snapshot.taskTitle }}</b>
        </div>
        <div class="row">
          <span>⏱ 番茄剩余</span>
          <b>{{ clock(snapshot?.remainSeconds ?? 0) }}</b>
        </div>
      </div>

      <p class="say">「就差一会儿了，我们一起坚持到铃声响起，好不好？」</p>

      <button class="back" @click="back">返回专注 ✊</button>

      <p class="note">选择坚持使用也没有关系，小熊会如实记录一次「强行分心」——<br />不指责，但求真实。明天再拦住它一次。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api, onPcEvent } from '../api'
import { clock } from '../../../shared/stats'
import type { PomodoroSnapshot } from '../../../shared/types'
import BearAvatar from '../components/BearAvatar.vue'

const snapshot = ref<PomodoroSnapshot | null>(null)
const processName = ref('')

onMounted(async () => {
  // 从 #shield?p=xxx 读取进程名
  const m = /p=([^&]+)/.exec(window.location.hash)
  processName.value = m ? decodeURIComponent(m[1]).replace(/\.exe$/i, '') : ''
  snapshot.value = await api.snapshot()
  onPcEvent((e) => {
    if (e.type === 'snapshot') snapshot.value = e.data as PomodoroSnapshot
  })
})

function back(): void {
  void api.shieldBack()
}
</script>

<style scoped>
.shield {
  width: 100vw;
  height: 100vh;
  background:
    radial-gradient(ellipse at 50% 30%, rgba(255, 107, 87, 0.18), transparent 60%),
    linear-gradient(160deg, #241c17 0%, #3a2a22 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #f5ede4;
}

.shield-card {
  text-align: center;
  max-width: 520px;
  padding: 40px;
  animation: popIn 0.3s ease;
}

h1 {
  font-size: 34px;
  margin: 18px 0 8px;
}

.detect {
  font-size: 15px;
  color: #ffb9a8;
  margin-bottom: 22px;
}

.detect b {
  border-bottom: 2px dashed #ffb9a8;
}

.info {
  display: inline-flex;
  flex-direction: column;
  gap: 8px;
  background: rgba(255, 255, 255, 0.07);
  border-radius: 14px;
  padding: 14px 26px;
  margin-bottom: 18px;
}

.row {
  display: flex;
  justify-content: space-between;
  gap: 40px;
  font-size: 14px;
}

.row span {
  color: #c9b8a8;
}

.say {
  font-size: 14px;
  color: #d9c8b8;
  margin-bottom: 24px;
  line-height: 1.8;
}

.back {
  background: linear-gradient(135deg, #ff6b57, #ff9a57);
  color: #fff;
  font-size: 18px;
  font-weight: 700;
  padding: 15px 52px;
  border-radius: 999px;
  box-shadow: 0 10px 30px rgba(255, 107, 87, 0.4);
  transition: transform 0.15s;
}

.back:hover {
  transform: translateY(-2px) scale(1.03);
}

.note {
  margin-top: 26px;
  font-size: 12px;
  color: #9a8a7a;
  line-height: 1.8;
}
</style>
