import type { GenerateRequest } from "./prompt";
import type { Plan } from "./plans";
import type { AccountInfo, BatchSummary, CurrentUser, HistoryEntry, SendRecord, StoredComment } from "./records";

export type { AccountInfo, BatchSummary, CurrentUser, HistoryEntry, SendRecord, StoredComment };

export type GeneratedCandidate = { text: string; angle: string; issues: string[]; style?: string[]; plan?: Plan };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new Error("连接服务器失败，请检查网络。");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (res.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/auth/")) {
    // 登录过期了：回登录页，登录完再回来
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    throw new Error("登录已过期，请重新登录。");
  }
  if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
  return data;
}

export function fetchStatus() {
  return request<{ aiReady: boolean; model: string | null }>("/api/comment-studio/status");
}

/** avoidKeys / avoidWindow：让服务器查这些学生最近几次的评语，这次写得不一样 */
export type GenerateBody = GenerateRequest & { avoidKeys?: string[]; avoidWindow?: number; batchId?: string | null };

export function generateCandidates(body: GenerateBody) {
  return request<{ candidates: GeneratedCandidate[]; model: string; elapsedMs: number; avoided?: number }>(
    "/api/comment-studio/generate",
    { method: "POST", body: JSON.stringify(body) },
  );
}

export async function fetchComments() {
  return (await request<{ comments: StoredComment[] }>("/api/comment-studio/comments")).comments;
}

export async function saveComment(input: { title?: string; text: string; signatureKey: string; purpose: string }) {
  return (
    await request<{ comment: StoredComment }>("/api/comment-studio/comments", {
      method: "POST",
      body: JSON.stringify(input),
    })
  ).comment;
}

export async function updateSavedComment(
  id: string,
  input: { title?: string; text?: string; markUsed?: boolean },
) {
  return (
    await request<{ comment: StoredComment }>(`/api/comment-studio/comments/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    })
  ).comment;
}

export async function deleteSavedComment(id: string) {
  await request(`/api/comment-studio/comments/${encodeURIComponent(id)}`, { method: "DELETE" });
}

// ---- 账号 ----
export async function logout() {
  await request("/api/auth/logout", { method: "POST" });
}

export async function changePassword(oldPassword: string, newPassword: string) {
  await request("/api/auth/password", { method: "POST", body: JSON.stringify({ oldPassword, newPassword }) });
}

export async function fetchUsers() {
  return (await request<{ users: AccountInfo[] }>("/api/admin/users")).users;
}

export async function createAccount(input: { username: string; displayName: string; password: string }) {
  return (await request<{ user: AccountInfo }>("/api/admin/users", { method: "POST", body: JSON.stringify(input) })).user;
}

export async function updateAccount(id: string, patch: { displayName?: string; password?: string; disabled?: boolean }) {
  return (
    await request<{ user: AccountInfo }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    })
  ).user;
}

// ---- 存档 ----
export async function createBatch(input: { fileName: string; purpose: string; studentCount: number }) {
  return (await request<{ id: string }>("/api/comment-studio/batches", { method: "POST", body: JSON.stringify(input) })).id;
}

export async function fetchBatches() {
  return (await request<{ batches: BatchSummary[] }>("/api/comment-studio/batches")).batches;
}

export async function fetchBatchSends(id: string) {
  return (await request<{ sends: SendRecord[] }>(`/api/comment-studio/batches/${encodeURIComponent(id)}`)).sends;
}

export async function deleteBatch(id: string) {
  await request(`/api/comment-studio/batches/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function searchArchive(q: string) {
  return (await request<{ sends: SendRecord[] }>(`/api/comment-studio/archive-search?q=${encodeURIComponent(q)}`)).sends;
}

export async function recordSend(input: {
  batchId: string;
  studentKey: string;
  studentId: string;
  studentName: string;
  signatureKey: string;
  template: string | null;
  text: string;
  facts: Record<string, unknown>;
}) {
  await request("/api/comment-studio/sends", { method: "POST", body: JSON.stringify(input) });
}

export async function removeSend(batchId: string, studentKey: string) {
  await request("/api/comment-studio/sends", { method: "DELETE", body: JSON.stringify({ batchId, studentKey }) });
}

export async function fetchHistory(studentKeys: string[], excludeBatchId?: string | null) {
  return (
    await request<{ history: Record<string, HistoryEntry[]> }>("/api/comment-studio/history", {
      method: "POST",
      body: JSON.stringify({ studentKeys, excludeBatchId: excludeBatchId ?? undefined }),
    })
  ).history;
}
