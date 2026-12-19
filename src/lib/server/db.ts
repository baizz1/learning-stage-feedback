import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";

/**
 * 服务器数据库：DATA_DIR/app.db（Node 自带的 SQLite，不需要另装软件）。
 *
 * - users     老师账号（管理员统一开）
 * - sessions  登录状态（只存令牌的哈希）
 * - comments  评语库，每位老师各用各的
 * - batches   每一次反馈（导入一张表、点“开始写评语”算一次）
 * - sends     存档：每个学生在某一次反馈里最后复制出去的评语
 *
 * 只适合单进程部署。
 */

// 用 getBuiltinModule 取 node:sqlite，绕开打包工具（webpack 还不认识这个内置模块）
const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");

export type Db = DatabaseSyncType;

export function dataDir() {
  return process.env.DATA_DIR?.trim() || path.join(process.cwd(), "data");
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'teacher',
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  signature_key TEXT NOT NULL,
  signature_label TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  use_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS comments_user ON comments(user_id);
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT '',
  student_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS batches_user ON batches(user_id, created_at);
CREATE TABLE IF NOT EXISTS sends (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  student_key TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  signature_key TEXT NOT NULL,
  template TEXT,
  template_anon TEXT NOT NULL,
  text TEXT NOT NULL,
  facts_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (batch_id, student_key)
);
CREATE INDEX IF NOT EXISTS sends_student ON sends(user_id, student_key, created_at);
`;

let db: Db | null = null;
let openedFor = "";

export function getDb(): Db {
  const dir = dataDir();
  if (db && openedFor === dir) return db;
  mkdirSync(dir, { recursive: true });
  const conn = new DatabaseSync(path.join(dir, "app.db"));
  conn.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  conn.exec(SCHEMA);
  db = conn;
  openedFor = dir;
  return conn;
}

/** 测试用：关掉连接，下次 getDb 重新打开 */
export function closeDb() {
  db?.close();
  db = null;
  openedFor = "";
}

export function nowIso() {
  return new Date().toISOString();
}

export function transaction<T>(conn: Db, work: () => T): T {
  conn.exec("BEGIN");
  try {
    const result = work();
    conn.exec("COMMIT");
    return result;
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  }
}

/** 旧版本 JSON 文件里的评语库，第一次建管理员时归到管理员名下 */
export function readLegacyComments(): Record<string, unknown>[] {
  const file = path.join(dataDir(), "app-data.json");
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { savedComments?: unknown };
    return Array.isArray(parsed.savedComments) ? (parsed.savedComments as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
}

export function archiveLegacyFile() {
  const file = path.join(dataDir(), "app-data.json");
  if (existsSync(file)) renameSync(file, `${file}.migrated-${Date.now()}`);
}
