import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { archiveLegacyFile, getDb, nowIso, readLegacyComments, transaction } from "./db";

/**
 * 账号与登录。
 * - 管理员统一开账号，老师不能自己注册
 * - 第一次启动时，用 .env.local 里的 ADMIN_USER / ADMIN_PASSWORD（没有就用旧的 ACCESS_USER / ACCESS_PASSWORD）建管理员
 * - 密码用 scrypt 加盐保存；登录令牌只存哈希
 */

export const SESSION_COOKIE = "xq_session";
const SESSION_DAYS = 30;

export type Role = "admin" | "teacher";
export type User = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
};

type UserRow = {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: string;
  disabled: number;
  created_at: string;
  last_login_at: string | null;
};

export class AuthError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role === "admin" ? "admin" : "teacher",
    disabled: row.disabled === 1,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

export function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string) {
  const [scheme, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

function checkUsername(username: string) {
  if (!/^[A-Za-z0-9_.\-一-龥]{2,32}$/.test(username)) {
    throw new AuthError("账号只能用 2–32 位字母、数字、汉字、下划线或点。");
  }
}

function checkPassword(password: string) {
  if (password.length < 6) throw new AuthError("密码至少 6 位。");
  if (password.length > 128) throw new AuthError("密码太长了。");
}

/** 没有任何账号时，按环境变量建第一个管理员，并把旧版本的评语库归到他名下 */
export function ensureAdmin() {
  const db = getDb();
  const count = (db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
  if (count > 0) return;
  const username = (process.env.ADMIN_USER || process.env.ACCESS_USER || "").trim();
  const password = process.env.ADMIN_PASSWORD || process.env.ACCESS_PASSWORD || "";
  if (!username || !password) return;
  const id = randomUUID();
  const now = nowIso();
  transaction(db, () => {
    db.prepare(
      "INSERT INTO users (id, username, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)",
    ).run(id, username, "管理员", hashPassword(password), now);
    const insert = db.prepare(
      `INSERT INTO comments (id, user_id, title, text, signature_key, signature_label, purpose, created_at, updated_at, use_count, last_used_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const c of readLegacyComments()) {
      if (typeof c.text !== "string" || typeof c.signatureKey !== "string") continue;
      insert.run(
        randomUUID(),
        id,
        String(c.title ?? c.signatureLabel ?? "评语"),
        c.text,
        c.signatureKey,
        String(c.signatureLabel ?? ""),
        String(c.purpose ?? ""),
        String(c.createdAt ?? now),
        String(c.updatedAt ?? now),
        Number(c.useCount) || 0,
        typeof c.lastUsedAt === "string" ? c.lastUsedAt : null,
      );
    }
  });
  archiveLegacyFile();
}

// ---- 登录限速：同一账号或同一 IP 连续输错 5 次，锁 5 分钟 ----
const failures = new Map<string, { count: number; until: number }>();
const LOCK_MS = 5 * 60 * 1000;

function checkLocked(keys: string[]) {
  const now = Date.now();
  for (const key of keys) {
    const f = failures.get(key);
    if (f && f.until > now) throw new AuthError("输错次数太多，请 5 分钟后再试。", 429);
  }
}

function recordFailure(keys: string[]) {
  const now = Date.now();
  for (const key of keys) {
    const f = failures.get(key) ?? { count: 0, until: 0 };
    f.count += 1;
    if (f.count >= 5) {
      f.until = now + LOCK_MS;
      f.count = 0;
    }
    failures.set(key, f);
  }
}

export function login(username: string, password: string, ip: string) {
  ensureAdmin();
  const name = username.trim();
  // 没有反向代理时拿不到真实 IP，只按账号锁，免得一个人输错把所有老师都锁在外面
  const keys = ip && ip !== "local" ? [`u:${name.toLowerCase()}`, `ip:${ip}`] : [`u:${name.toLowerCase()}`];
  checkLocked(keys);
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE username = ?").get(name) as UserRow | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    recordFailure(keys);
    throw new AuthError("账号或密码不对。", 401);
  }
  if (row.disabled) throw new AuthError("这个账号已停用，请联系管理员。", 403);
  for (const key of keys) failures.delete(key);

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400_000);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now.toISOString());
  db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    sha256(token),
    row.id,
    now.toISOString(),
    expires.toISOString(),
  );
  db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now.toISOString(), row.id);
  return { token, maxAge: SESSION_DAYS * 86400, user: toUser({ ...row, last_login_at: now.toISOString() }) };
}

export function logout(token: string | undefined) {
  if (token) getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

export function userFromToken(token: string | undefined): User | null {
  if (!token) return null;
  const row = getDb()
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`,
    )
    .get(sha256(token), nowIso()) as UserRow | undefined;
  return row ? toUser(row) : null;
}

// ---- 管理员：账号管理 ----
export function listUsers(): User[] {
  return (getDb().prepare("SELECT * FROM users ORDER BY created_at").all() as UserRow[]).map(toUser);
}

export function createUser(input: { username: string; displayName: string; password: string; role?: Role }) {
  const username = input.username.trim();
  const displayName = input.displayName.trim().slice(0, 20) || username;
  checkUsername(username);
  checkPassword(input.password);
  const db = getDb();
  if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(username)) throw new AuthError("这个账号已经有人用了。");
  const id = randomUUID();
  db.prepare(
    "INSERT INTO users (id, username, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(id, username, displayName, hashPassword(input.password), input.role === "admin" ? "admin" : "teacher", nowIso());
  return toUser(db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow);
}

export function updateUser(
  actor: User,
  id: string,
  patch: { displayName?: string; password?: string; disabled?: boolean },
) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  if (!row) throw new AuthError("没有这个账号。", 404);
  if (patch.disabled !== undefined) {
    if (row.id === actor.id) throw new AuthError("不能停用自己的账号。");
    db.prepare("UPDATE users SET disabled = ? WHERE id = ?").run(patch.disabled ? 1 : 0, id);
    if (patch.disabled) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  }
  if (patch.displayName !== undefined) {
    const name = patch.displayName.trim().slice(0, 20);
    if (name) db.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(name, id);
  }
  if (patch.password !== undefined) {
    checkPassword(patch.password);
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(patch.password), id);
    // 改密码后别处的登录失效（自己当前这次除外由调用方重新登录处理）
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  }
  return toUser(db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow);
}

export function changeOwnPassword(user: User, oldPassword: string, newPassword: string) {
  const row = getDb().prepare("SELECT * FROM users WHERE id = ?").get(user.id) as UserRow | undefined;
  if (!row || !verifyPassword(oldPassword, row.password_hash)) throw new AuthError("原密码不对。");
  checkPassword(newPassword);
  getDb().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), user.id);
}
