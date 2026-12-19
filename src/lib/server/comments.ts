import { randomUUID } from "node:crypto";
import type { StoredComment } from "../comment-studio/records";
import { parseSignatureKey, signatureLabel } from "../comment-studio/facts";
import { templateSlots } from "../comment-studio/template";
import { slotDef } from "../comment-studio/slots";
import { getDb, nowIso } from "./db";

/** 评语库：每位老师各用各的 */

export type CommentInput = {
  title?: unknown;
  text?: unknown;
  signatureKey?: unknown;
  purpose?: unknown;
};

const MAX_TEXT = 1200;

export class CommentInputError extends Error {}

type Row = {
  id: string;
  title: string;
  text: string;
  signature_key: string;
  signature_label: string;
  purpose: string;
  created_at: string;
  updated_at: string;
  use_count: number;
  last_used_at: string | null;
};

const toComment = (r: Row): StoredComment => ({
  id: r.id,
  title: r.title,
  text: r.text,
  signatureKey: r.signature_key,
  signatureLabel: r.signature_label,
  purpose: r.purpose,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  useCount: r.use_count,
  lastUsedAt: r.last_used_at,
});

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function checkTemplate(text: string) {
  if (!text) throw new CommentInputError("评语内容不能为空。");
  if (text.length > MAX_TEXT) throw new CommentInputError("评语太长了。");
  const unknown = templateSlots(text).filter((key) => !slotDef(key));
  if (unknown.length) throw new CommentInputError(`评语里有认不出的空位：${unknown.join("、")}`);
}

function getOne(userId: string, id: string) {
  const row = getDb().prepare("SELECT * FROM comments WHERE id = ? AND user_id = ?").get(id, userId) as Row | undefined;
  return row ? toComment(row) : null;
}

export function listComments(userId: string) {
  const rows = getDb()
    .prepare("SELECT * FROM comments WHERE user_id = ? ORDER BY COALESCE(last_used_at, updated_at) DESC")
    .all(userId) as Row[];
  return rows.map(toComment);
}

export function createComment(userId: string, input: CommentInput) {
  const text = cleanText(input.text, MAX_TEXT + 1);
  checkTemplate(text);
  const key = cleanText(input.signatureKey, 40);
  const sig = parseSignatureKey(key);
  if (!sig) throw new CommentInputError("评语缺少适用情况。");
  const db = getDb();
  const duplicate = db
    .prepare("SELECT * FROM comments WHERE user_id = ? AND text = ? AND signature_key = ?")
    .get(userId, text, key) as Row | undefined;
  if (duplicate) return toComment(duplicate);
  const id = randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO comments (id, user_id, title, text, signature_key, signature_label, purpose, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, userId, cleanText(input.title, 40) || signatureLabel(sig), text, key, signatureLabel(sig), cleanText(input.purpose, 60), now, now);
  return getOne(userId, id)!;
}

export function updateComment(userId: string, id: string, input: CommentInput & { markUsed?: unknown }) {
  const current = getOne(userId, id);
  if (!current) return null;
  const db = getDb();
  const now = nowIso();
  if (input.text !== undefined) {
    const text = cleanText(input.text, MAX_TEXT + 1);
    checkTemplate(text);
    db.prepare("UPDATE comments SET text = ?, updated_at = ? WHERE id = ?").run(text, now, id);
  }
  if (input.title !== undefined) {
    const title = cleanText(input.title, 40);
    if (title) db.prepare("UPDATE comments SET title = ?, updated_at = ? WHERE id = ?").run(title, now, id);
  }
  if (input.markUsed === true) {
    db.prepare("UPDATE comments SET use_count = use_count + 1, last_used_at = ? WHERE id = ?").run(now, id);
  }
  return getOne(userId, id);
}

export function deleteComment(userId: string, id: string) {
  const result = getDb().prepare("DELETE FROM comments WHERE id = ? AND user_id = ?").run(id, userId);
  return Number(result.changes) > 0;
}
