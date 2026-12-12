/**
 * 小熊番茄 —— 数据库连接与迁移（node-sqlite3-wasm，零原生编译）
 */
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import type { Database } from 'node-sqlite3-wasm'
import { Database as SqliteDatabase } from 'node-sqlite3-wasm'
import { localDayKey } from '../../shared/types'

export type DB = Database

let db: DB | null = null

const SCHEMA = `
CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#999999',
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER,
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'mid',
  due_date TEXT,
  estimate_pomodoros INTEGER NOT NULL DEFAULT 1,
  estimate_minutes INTEGER,
  actual_pomodoros INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  intercept TEXT NOT NULL DEFAULT 'follow',
  repeat_rule TEXT NOT NULL DEFAULT 'none',
  is_today INTEGER NOT NULL DEFAULT 0,
  today_date TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS pomodoros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER,
  subject_id INTEGER,
  mode TEXT NOT NULL,
  discipline TEXT NOT NULL,
  guard_mode TEXT NOT NULL,
  day_key TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  planned_minutes INTEGER NOT NULL DEFAULT 25,
  actual_seconds INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running',
  pause_count INTEGER NOT NULL DEFAULT 0,
  abandon_reason TEXT,
  task_switched INTEGER NOT NULL DEFAULT 0,
  is_manual INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_pomodoros_day ON pomodoros(day_key);
CREATE INDEX IF NOT EXISTS idx_pomodoros_task ON pomodoros(task_id);

CREATE TABLE IF NOT EXISTS distractions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pomodoro_id INTEGER,
  process_name TEXT NOT NULL,
  window_title TEXT NOT NULL DEFAULT '',
  day_key TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL,
  is_false_positive INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_distractions_day ON distractions(day_key);
CREATE INDEX IF NOT EXISTS idx_distractions_pomo ON distractions(pomodoro_id);

CREATE TABLE IF NOT EXISTS quick_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pomodoro_id INTEGER,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS active_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS web_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain TEXT NOT NULL,
  started_at TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  day_key TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_web_visits_day ON web_visits(day_key);

/* 幂等防护：扩展崩溃重发同一批会产生完全相同的 (domain, started_at, duration_sec)，
 * UNIQUE 索引让 insertBatch 用 INSERT OR IGNORE 直接吞掉；先清历史重复，
 * 否则老库上 CREATE UNIQUE INDEX 会因已有重复行而失败、应用无法启动 */
DELETE FROM web_visits WHERE id NOT IN (
  SELECT MIN(id) FROM web_visits GROUP BY domain, started_at, duration_sec
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_web_visits_row ON web_visits(domain, started_at, duration_sec);

CREATE TABLE IF NOT EXISTS review_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER,
  subject_id INTEGER,
  title TEXT NOT NULL,
  stage INTEGER NOT NULL DEFAULT 1,
  created_day_key TEXT NOT NULL,
  due_day_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS idx_review_due ON review_items(status, due_day_key);
`

/** 打开（或复用）数据库连接并执行迁移 */
export function openDatabase(userDataDir: string): DB {
  if (db) return db
  const dataDir = join(userDataDir, 'data')
  mkdirSync(dataDir, { recursive: true })
  db = new SqliteDatabase(join(dataDir, 'pomocub.db'))
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec(SCHEMA)
  migrate(db)
  return db
}

/** 增量迁移：CREATE TABLE IF NOT EXISTS 不会给老库补新列，这里按列名检查补齐 */
function migrate(db: DB): void {
  const cols = all<{ name: string }>(db, 'PRAGMA table_info(tasks)')
  if (!cols.some((c) => c.name === 'estimate_minutes')) {
    db.exec('ALTER TABLE tasks ADD COLUMN estimate_minutes INTEGER')
  }
}

export function getDatabase(): DB {
  if (!db) throw new Error('database not opened')
  return db
}

export function closeDatabase(): void {
  if (db) {
    db.close()
    db = null
  }
}

/* ---------- 安全执行助手（prepare + run/all + finalize） ---------- */

function norm(v: unknown): unknown {
  if (typeof v === 'boolean') return v ? 1 : 0
  if (v === undefined) return null
  return v
}

type BindParam = null | number | string | bigint | Uint8Array
type BindList = BindParam[]

export function run(db: DB, sql: string, ...params: unknown[]): { changes: number; lastInsertRowid: number } {
  const stmt = db.prepare(sql)
  try {
    const r = stmt.run(params.map(norm) as BindList)
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }
  } finally {
    stmt.finalize()
  }
}

export function all<T = Record<string, unknown>>(db: DB, sql: string, ...params: unknown[]): T[] {
  const stmt = db.prepare(sql)
  try {
    return stmt.all(params.map(norm) as BindList) as T[]
  } finally {
    stmt.finalize()
  }
}

export function get<T = Record<string, unknown>>(db: DB, sql: string, ...params: unknown[]): T | undefined {
  const stmt = db.prepare(sql)
  try {
    return stmt.get(params.map(norm) as BindList) as T | undefined
  } finally {
    stmt.finalize()
  }
}

export { localDayKey }
