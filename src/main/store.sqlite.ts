/**
 * 小熊蕃茄 —— PomodoroStore 的 SQLite 实现（状态机引擎与数据库解耦）
 */
import type { DB } from './db'
import { get, run } from './db'
import { pomodorosRepo, stateRepo, tasksRepo } from './db/repos'
import type { PomodoroStore } from './services/pomodoro.service'
import type { PomodoroRecord, Task } from '../shared/types'
import { localDayKey } from '../shared/types'

export function createSqliteStore(db: DB): PomodoroStore {
  return {
    insertRecord: (p) => pomodorosRepo.insert(db, p),
    updateRecord: (id, patch) => pomodorosRepo.update(db, id, patch),
    findRunningRecord: (): PomodoroRecord | undefined => pomodorosRepo.findRunning(db),
    taskById: (id): Task | undefined => tasksRepo.byId(db, id),
    incTaskActualPomodoros: (id) => {
      const t = tasksRepo.byId(db, id)
      if (t) tasksRepo.update(db, id, { actualPomodoros: t.actualPomodoros + 1 })
    },
    completedTodayCount: () => {
      const r = get<{ c: number }>(
        db,
        "SELECT COUNT(*) c FROM pomodoros WHERE day_key = ? AND status = 'completed'",
        localDayKey()
      )
      return Number(r?.c ?? 0)
    },
    saveActiveState: (payload) => stateRepo.saveActive(db, payload),
    loadActiveState: () => stateRepo.loadActive(db)
  }
}

export { run, localDayKey }
