<template>
  <div class="page tasks">
    <!-- 新建任务 -->
    <div class="card new-task">
      <input
        v-model="draft.title"
        class="nt-title"
        placeholder="要做什么？回车快速创建（Alt+Shift+Q 全局呼出）"
        @keydown.enter="create"
      />
      <div class="nt-row">
        <select v-model="draft.subjectId">
          <option :value="null">无科目</option>
          <option v-for="s in store.subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
        <select v-model="draft.priority">
          <option value="high">🔴 高</option>
          <option value="mid">🟡 中</option>
          <option value="low">🟢 低</option>
        </select>
        <select v-model="draft.intercept">
          <option value="follow">拦截：跟随全局</option>
          <option value="gentle">拦截：强制温和</option>
          <option value="strict">拦截：强制强拦截</option>
        </select>
        <select v-model="draft.repeatRule">
          <option value="none">不重复</option>
          <option value="daily">每天</option>
          <option value="weekday">工作日</option>
          <option value="weekly">每周</option>
        </select>
        <div class="nt-est">
          <span class="est-label">⏱ 预计用时</span>
          <button type="button" class="est-btn" @click="draft.estimateMinutes = Math.max(5, draft.estimateMinutes - 5)">−</button>
          <b class="est-num">{{ draft.estimateMinutes }} 分钟</b>
          <button type="button" class="est-btn" @click="draft.estimateMinutes = Math.min(480, draft.estimateMinutes + 5)">＋</button>
          <span class="est-mins">≈ 🍅×{{ estPomos }}</span>
        </div>
        <label class="today-chk"><input type="checkbox" v-model="draft.isToday" />加入今日</label>
        <button class="btn primary" @click="create">添加</button>
      </div>
      <p class="hint">
        ⏱ 用分钟估时间更直观，1 个番茄 = 当前专注时长（{{ store.settings.focusMinutes }} 分钟）。
        做完后小熊会对比「实际用了几个 / 预计几个」番茄，帮你越估越准。
      </p>
      <p class="hint" v-if="draft.intercept === 'strict'">
        强拦截任务开启时自动切到学霸模式，并按科目放行对应学习软件（如数学→计算器）。
      </p>
    </div>

    <!-- 科目管理 -->
    <div class="card subjects">
      <div class="sec-head">
        <h3>📚 科目待办集</h3>
        <div class="subj-add">
          <input v-model="newSubject" placeholder="新科目名" @keydown.enter="addSubject" />
          <button class="btn small" @click="addSubject">添加</button>
        </div>
      </div>
      <div class="subj-list">
        <span
          v-for="s in store.subjects"
          :key="s.id"
          class="subj tag"
          :style="{ background: s.color + '22', color: s.color }"
        >
          <template v-if="editingId === s.id">
            <input
              :ref="bindEditInput"
              v-model="editingName"
              class="subj-edit"
              :maxlength="SUBJECT_NAME_MAX"
              placeholder="科目名"
              @keydown.enter.prevent="commitRename"
              @keydown.esc.prevent="cancelRename"
              @blur="commitRename"
            />
          </template>
          <template v-else>
            <span class="subj-name" title="双击改科目名" @dblclick="startRename(s)">{{ s.name }}</span>
            · {{ countBy(s.id) }} 任务
            <i class="rm" @click="removeSubject(s.id)">×</i>
          </template>
        </span>
      </div>
    </div>

    <!-- 任务列表 -->
    <div class="card list">
      <div class="sec-head">
        <h3>🗂 全部任务（{{ store.allTasks.length }}）</h3>
        <div class="filters">
          <button v-for="f in filters" :key="f.key" class="btn small" :class="{ primary: filter === f.key }" @click="filter = f.key">
            {{ f.label }}
          </button>
        </div>
      </div>
      <div class="task-rows">
        <div v-for="t in filtered" :key="t.id" class="task-row" :class="{ done: t.status === 'done' }">
          <button class="check" :class="{ checked: t.status === 'done' }" @click="toggle(t)">
            {{ t.status === 'done' ? '✓' : '' }}
          </button>
          <span class="dot" :style="{ background: subjColor(t.subjectId) }"></span>
          <div class="tr-main">
            <div class="tr-title">{{ t.title }}</div>
            <div class="tr-meta">
              <span v-if="subjName(t.subjectId)" class="tag">{{ subjName(t.subjectId) }}</span>
              <span v-if="inTodayList(t, store.dayKey)" class="tag">📍今日</span>
              <span v-if="t.dueDate" class="tag">📅 {{ t.dueDate }}</span>
              <span class="tag">🍅 {{ t.actualPomodoros }}/{{ t.estimatePomodoros }}</span>
              <span v-if="t.intercept !== 'follow'" class="tag">{{ t.intercept === 'strict' ? '🛡️' : '🧸' }}</span>
            </div>
          </div>
          <button
            v-if="t.status === 'active' && !inTodayList(t, store.dayKey)"
            class="btn small"
            @click="toToday(t.id)"
          >
            加入今日
          </button>
          <button class="btn small danger" @click="remove(t.id)">删除</button>
        </div>
        <div v-if="filtered.length === 0" class="empty">暂无任务</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { useAppStore } from '../stores/app'
import { api } from '../api'
import { SUBJECT_NAME_MAX, type Task } from '../../../shared/types'
import { inTodayList } from '../../../shared/today-list'

const store = useAppStore()
const filter = ref<'all' | 'today' | 'active' | 'done'>('all')
const filters = [
  { key: 'all' as const, label: '全部' },
  { key: 'today' as const, label: '今日' },
  { key: 'active' as const, label: '进行中' },
  { key: 'done' as const, label: '已完成' }
]

const draft = reactive({
  title: '',
  subjectId: null as number | null,
  priority: 'mid' as 'high' | 'mid' | 'low',
  intercept: 'follow' as Task['intercept'],
  repeatRule: 'none' as Task['repeatRule'],
  estimateMinutes: 25,
  isToday: true
})

/** 分钟 → 番茄数（进度统计口径仍用番茄，创建时派生写入） */
const estPomos = computed(() => Math.max(1, Math.round(draft.estimateMinutes / (store.settings.focusMinutes || 25))))

const newSubject = ref('')

const filtered = computed(() => {
  const list = store.allTasks
  // 用与主进程 `listToday` 相同的口径：顺延到明天的、往天的完成实例都不算今日
  if (filter.value === 'today') return list.filter((t) => inTodayList(t, store.dayKey))
  if (filter.value === 'active') return list.filter((t) => t.status === 'active')
  if (filter.value === 'done') return list.filter((t) => t.status === 'done')
  return list
})

function subjColor(id: number | null): string {
  return store.subjects.find((s) => s.id === id)?.color ?? 'var(--border)'
}

function subjName(id: number | null): string {
  return store.subjects.find((s) => s.id === id)?.name ?? ''
}

function countBy(id: number): number {
  return store.allTasks.filter((t) => t.subjectId === id).length
}

async function create(): Promise<void> {
  const title = draft.title.trim()
  if (!title) {
    store.say('remind', '先写下要做什么，再点添加哦～')
    return
  }
  const created = await api.createTask({ ...draft, title, estimatePomodoros: estPomos.value })
  if (!created) {
    store.say('remind', '任务创建失败了，小熊记录了错误，请重试一次～')
    return
  }
  draft.title = ''
  await store.refreshTasks()
  store.say('cheer', `「${title}」已加入清单${draft.isToday ? '和今日待办' : ''}！预计 ${draft.estimateMinutes} 分钟`)
}

async function toggle(t: Task): Promise<void> {
  if (t.status === 'done') await api.reopenTask(t.id)
  else await api.completeTask(t.id)
  await store.refreshTasks()
}

async function remove(id: number): Promise<void> {
  await api.removeTask(id)
  await store.refreshTasks()
}

async function toToday(id: number): Promise<void> {
  await api.addToToday(id)
  await store.refreshTasks()
}

async function addSubject(): Promise<void> {
  const name = newSubject.value.trim()
  if (!name) return
  const palette = ['#E85D4C', '#4C7EE8', '#52A054', '#8E5AC8', '#E8A23C', '#3CB8B4', '#D45A9E', '#7A6B5D']
  const color = palette[store.subjects.length % palette.length]
  await api.createSubject(name, color)
  newSubject.value = ''
  store.subjects = await api.listSubjects()
}

async function removeSubject(id: number): Promise<void> {
  await api.removeSubject(id)
  store.subjects = await api.listSubjects()
  await store.refreshTasks()
}

/* ---------- 科目重命名：双击科目标签 → 内联输入（Enter 保存 / Esc 取消 / 失焦保存） ---------- */

const editingId = ref<number | null>(null)
const editingName = ref('')
const editInput = ref<HTMLInputElement | null>(null)

/** 内联输入框的模板 ref（在 v-for 里不能用字符串 ref 取到单个元素） */
function bindEditInput(el: unknown): void {
  editInput.value = (el as HTMLInputElement | null) ?? null
}

async function startRename(s: { id: number; name: string }): Promise<void> {
  editingId.value = s.id
  editingName.value = s.name
  await nextTick()
  editInput.value?.focus()
  editInput.value?.select()
}

function cancelRename(): void {
  editingId.value = null
  editingName.value = ''
}

async function commitRename(): Promise<void> {
  const id = editingId.value
  if (id === null) return
  // 先收口再 await：Enter 与随后的 blur 会连着触发，避免重复改名
  editingId.value = null
  const name = editingName.value.trim()
  editingName.value = ''
  const prev = store.subjects.find((s) => s.id === id)
  if (!prev || !name || name === prev.name) return
  const saved = await api.renameSubject(id, name)
  store.subjects = await api.listSubjects()
  if (!saved) {
    store.say('remind', `改名没成功：科目名不能为空，最多 ${SUBJECT_NAME_MAX} 个字～`)
    return
  }
  store.say('cheer', `科目已改名为「${saved.name}」`)
}
</script>

<style scoped>
.tasks {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.new-task {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.nt-title {
  font-size: 15px;
  padding: 11px 14px;
}

.nt-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}

.nt-row select {
  font-size: 12px;
}

.nt-est {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--card-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 4px 10px;
}

.est-label {
  font-size: 12px;
  color: var(--text-2);
  white-space: nowrap;
}

.est-btn {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1.5px solid var(--border);
  background: var(--card);
  font-size: 15px;
  font-weight: 700;
  color: var(--primary);
  line-height: 1;
}

.est-btn:hover {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.est-num {
  font-size: 14px;
  min-width: 64px;
  text-align: center;
}

.est-mins {
  font-size: 11px;
  color: var(--text-2);
  white-space: nowrap;
}

.today-chk {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}

.hint {
  font-size: 12px;
  color: var(--text-2);
}

.sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.sec-head h3 {
  font-size: 15px;
}

.subj-add {
  display: flex;
  gap: 6px;
}

.subj-add input {
  width: 120px;
  padding: 5px 10px;
  font-size: 12px;
}

.subj-list {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.subj .rm {
  font-style: normal;
  margin-left: 6px;
  cursor: pointer;
  opacity: 0.6;
}

.subj-name {
  cursor: text;
}

.subj-edit {
  width: 96px;
  padding: 2px 6px;
  font-size: 12px;
  border-radius: 6px;
  border: 1px solid currentColor;
  background: var(--card);
}

.filters {
  display: flex;
  gap: 6px;
}

.task-rows .task-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 4px;
  border-bottom: 1px dashed var(--border);
}

.task-row:last-child {
  border-bottom: none;
}

.task-row.done .tr-title {
  text-decoration: line-through;
  color: var(--text-2);
}

.check {
  width: 22px;
  height: 22px;
  border-radius: 8px;
  border: 2px solid var(--border);
  color: #fff;
  font-size: 13px;
  flex-shrink: 0;
}

.check.checked {
  background: var(--green);
  border-color: var(--green);
}

.tr-main {
  flex: 1;
  min-width: 0;
}

.tr-title {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tr-meta {
  display: flex;
  gap: 6px;
  margin-top: 3px;
}

.empty {
  text-align: center;
  color: var(--text-2);
  font-size: 13px;
  padding: 18px;
}
</style>
