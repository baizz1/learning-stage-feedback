import { randomUUID } from "node:crypto";
import type { BatchSummary, HistoryEntry, SendRecord } from "../comment-studio/records";
import { parseSignatureKey } from "../comment-studio/facts";
import { isPlan, type Plan } from "../comment-studio/plans";
import { friendlyName } from "../learning-feedback/analysis";
import { getDb, nowIso, transaction } from "./db";

/**
 * 存档：每位老师发过的评语。
 * 一次反馈 = 一个 batch；同一次反馈里同一个学生复制多次，只留最后一次。
 * 存档里有学生姓名（只在本服务器、只给这位老师看）；交给 AI 的历史一律是去掉姓名的模板。
 */

export class ArchiveInputError extends Error {}

const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** 把文字里的学生姓名（全名、去姓的名字、亲切的叫法）换成 {{name}} */
export function stripNames(text: string, names: string[]) {
  const variants = new Set<string>();
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    variants.add(name);
    variants.add(friendlyName(name));
    const chars = [...name];
    if (chars.length >= 3) variants.add(chars.slice(1).join(""));
    if (chars.length >= 2) variants.add(chars.slice(-2).join(""));
  }
  let out = text;
  for (const v of [...variants].filter((v) => [...v].length >= 2).sort((a, b) => b.length - a.length)) {
    out = out.split(v).join("{{name}}");
  }
  return out.replace(/(\{\{name\}\})+/g, "{{name}}");
}

export function createBatch(userId: string, input: { fileName?: unknown; purpose?: unknown; studentCount?: unknown }) {
  const id = randomUUID();
  const now = nowIso();
  getDb()
    .prepare("INSERT INTO batches (id, user_id, file_name, purpose, student_count, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, userId, str(input.fileName, 120) || "未命名表格", str(input.purpose, 60), Math.max(0, Math.min(99999, Number(input.studentCount) || 0)), now);
  return id;
}

type BatchRow = { id: string; file_name: string; purpose: string; student_count: number; created_at: string; sent: number };

export function listBatches(userId: string): BatchSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT b.*, (SELECT COUNT(*) FROM sends s WHERE s.batch_id = b.id) AS sent
       FROM batches b WHERE b.user_id = ? ORDER BY b.created_at DESC LIMIT 200`,
    )
    .all(userId) as BatchRow[];
  return rows.map((r) => ({
    id: r.id,
    fileName: r.file_name,
    purpose: r.purpose,
    studentCount: r.student_count,
    sentCount: r.sent,
    createdAt: r.created_at,
  }));
}

export function deleteBatch(userId: string, batchId: string) {
  const result = getDb().prepare("DELETE FROM batches WHERE id = ? AND user_id = ?").run(batchId, userId);
  return Number(result.changes) > 0;
}

type SendRow = {
  id: string;
  batch_id: string;
  file_name?: string;
  student_key: string;
  student_name: string;
  signature_key: string;
  template: string | null;
  template_anon: string;
  text: string;
  created_at: string;
  updated_at: string;
};

const toSend = (r: SendRow): SendRecord => ({
  id: r.id,
  batchId: r.batch_id,
  batchFileName: r.file_name,
  studentKey: r.student_key,
  studentName: r.student_name,
  signatureKey: r.signature_key,
  text: r.text,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listSends(userId: string, batchId: string) {
  const rows = getDb()
    .prepare("SELECT * FROM sends WHERE user_id = ? AND batch_id = ? ORDER BY student_name")
    .all(userId, batchId) as SendRow[];
  return rows.map(toSend);
}

/** 按名字或学号找某个学生历次收到的评语 */
export function searchStudentSends(userId: string, query: string) {
  const q = query.trim().slice(0, 40);
  if (!q) return [];
  const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const rows = getDb()
    .prepare(
      `SELECT s.*, b.file_name FROM sends s JOIN batches b ON b.id = s.batch_id
       WHERE s.user_id = ? AND (s.student_name LIKE ? ESCAPE '\\' OR s.student_id LIKE ? ESCAPE '\\')
       ORDER BY s.student_name, s.created_at DESC LIMIT 200`,
    )
    .all(userId, like, like) as SendRow[];
  return rows.map(toSend);
}

export type SendInput = {
  batchId?: unknown;
  studentKey?: unknown;
  studentId?: unknown;
  studentName?: unknown;
  signatureKey?: unknown;
  /** 没改过时用的模板原文 */
  template?: unknown;
  text?: unknown;
  facts?: unknown;
};

/** 复制一次就记一次（同一次反馈里同一个学生覆盖） */
export function recordSend(userId: string, input: SendInput) {
  const batchId = str(input.batchId, 60);
  const studentKey = str(input.studentKey, 200);
  const studentName = str(input.studentName, 40);
  const text = str(input.text, 3000);
  const signatureKey = str(input.signatureKey, 40);
  if (!batchId || !studentKey || !studentName || !text) throw new ArchiveInputError("存档内容不完整。");
  if (!parseSignatureKey(signatureKey)) throw new ArchiveInputError("情况标签不合法。");
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM batches WHERE id = ? AND user_id = ?").get(batchId, userId)) {
    throw new ArchiveInputError("这次反馈的存档不在了，请刷新页面。");
  }
  const template = str(input.template, 3000) || null;
  // 存给差异化用的那份一定去掉姓名
  const templateAnon = stripNames(template ?? text, [studentName]);
  let facts = "{}";
  try {
    facts = JSON.stringify(input.facts ?? {}).slice(0, 4000);
  } catch {
    /* 数据不对就不存 */
  }
  const now = nowIso();
  db.prepare(
    `INSERT INTO sends (id, user_id, batch_id, student_key, student_id, student_name, signature_key, template, template_anon, text, facts_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (batch_id, student_key) DO UPDATE SET
       signature_key = excluded.signature_key, template = excluded.template, template_anon = excluded.template_anon,
       text = excluded.text, facts_json = excluded.facts_json, updated_at = excluded.updated_at`,
  ).run(
    randomUUID(),
    userId,
    batchId,
    studentKey,
    str(input.studentId, 60),
    studentName,
    signatureKey,
    template,
    templateAnon,
    text,
    facts,
    now,
    now,
  );
}

/** 撤销“已复制”时把这一条从存档里去掉 */
export function removeSend(userId: string, batchId: string, studentKey: string) {
  getDb().prepare("DELETE FROM sends WHERE user_id = ? AND batch_id = ? AND student_key = ?").run(userId, batchId, studentKey);
}

/**
 * 每个学生最近几次（不含这一次）收到的评语模板，新的在前。
 * 同一个学生只认学号+姓名完全一致的。
 */
export function studentHistory(userId: string, studentKeys: string[], options: { excludeBatchId?: string; limit?: number } = {}) {
  const limit = Math.max(1, Math.min(10, options.limit ?? 5));
  const exclude = options.excludeBatchId ?? "";
  const db = getDb();
  const stmt = db.prepare(
    `SELECT s.batch_id, s.signature_key, s.template_anon, b.created_at FROM sends s JOIN batches b ON b.id = s.batch_id
     WHERE s.user_id = ? AND s.student_key = ? AND s.batch_id <> ?
     ORDER BY b.created_at DESC LIMIT ?`,
  );
  const out: Record<string, HistoryEntry[]> = {};
  transaction(db, () => {
    for (const key of studentKeys.slice(0, 2000)) {
      const rows = stmt.all(userId, key, exclude, limit) as {
        batch_id: string;
        signature_key: string;
        template_anon: string;
        created_at: string;
      }[];
      if (rows.length) {
        out[key] = rows.map((r) => ({
          batchId: r.batch_id,
          createdAt: r.created_at,
          signatureKey: r.signature_key,
          template: r.template_anon,
        }));
      }
    }
  });
  return out;
}

/**
 * 给 AI 看的“最近发过的”：这一组学生在最近 window 次里用过的模板，
 * 去重后按用得多的排前面，最多 limit 条。
 */
export function recentTemplatesFor(
  userId: string,
  studentKeys: string[],
  window: number,
  options: { excludeBatchId?: string; limit?: number } = {},
) {
  if (window <= 0 || !studentKeys.length) return [];
  const history = studentHistory(userId, studentKeys, { excludeBatchId: options.excludeBatchId, limit: window });
  const counts = new Map<string, number>();
  for (const entries of Object.values(history)) {
    for (const e of entries) counts.set(e.template, (counts.get(e.template) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, options.limit ?? 6)
    .map(([t]) => t);
}

/** 这些学生最近 window 次评语用过的写法（复制时记在 facts.plan 里） */
export function recentPlansFor(userId: string, studentKeys: string[], window: number, options: { excludeBatchId?: string } = {}) {
  if (window <= 0 || !studentKeys.length) return [];
  const stmt = getDb().prepare(
    `SELECT s.facts_json FROM sends s JOIN batches b ON b.id = s.batch_id
     WHERE s.user_id = ? AND s.student_key = ? AND s.batch_id <> ?
     ORDER BY b.created_at DESC LIMIT ?`,
  );
  const plans: Plan[] = [];
  for (const key of studentKeys.slice(0, 2000)) {
    for (const row of stmt.all(userId, key, options.excludeBatchId ?? "", window) as { facts_json: string }[]) {
      try {
        const plan = (JSON.parse(row.facts_json) as { plan?: unknown }).plan;
        if (isPlan(plan)) plans.push(plan);
      } catch {
        /* 旧记录没有写法 */
      }
    }
  }
  return plans;
}
