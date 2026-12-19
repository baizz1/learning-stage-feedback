/**
 * 工作进度保存在老师自己浏览器的 IndexedDB 里（整张表格不上传服务器），按登录的账号分开存。
 * 刷新、关掉再打开都能接着做；换一张表会覆盖。
 */
import type { ParsedLearningWorkbook } from "@/lib/learning-feedback/types";
import type { GroupState, StudentState } from "./types";

export type SavedWorkspace = {
  version: 1;
  savedAt: number;
  workbook: ParsedLearningWorkbook;
  started: boolean;
  weakOverrides: Record<string, string[]>;
  groupStates: Record<string, GroupState>;
  studentStates: Record<string, StudentState>;
  selectedGroup: string | null;
  tab: "groups" | "students";
  /** 这一次反馈在服务器存档里的编号（复制第一条时建立） */
  batchId?: string | null;
};

const DB_NAME = "comment-studio";
const STORE = "workspace";
/** 加登录之前的旧进度 */
const LEGACY_KEY = "current";
const keyFor = (userId: string) => `user:${userId}`;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("浏览器不支持本地保存"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadWorkspace(userId: string): Promise<SavedWorkspace | null> {
  let saved = (await run("readonly", (s) => s.get(keyFor(userId)))) as SavedWorkspace | undefined;
  if (!saved) {
    // 升级前在这台电脑上做了一半的，交给第一个登录的人接着做
    saved = (await run("readonly", (s) => s.get(LEGACY_KEY))) as SavedWorkspace | undefined;
    if (saved) {
      await run("readwrite", (s) => s.put(saved, keyFor(userId)));
      await run("readwrite", (s) => s.delete(LEGACY_KEY));
    }
  }
  if (!saved || saved.version !== 1 || !saved.workbook?.rows?.length) return null;
  // 刷新时正在写的那几组，重新排队写
  const groupStates: Record<string, GroupState> = {};
  for (const [key, state] of Object.entries(saved.groupStates ?? {})) {
    groupStates[key] = state.status === "loading" ? { ...state, status: "queued" } : state;
  }
  return { ...saved, groupStates };
}

export async function saveWorkspace(userId: string, data: Omit<SavedWorkspace, "version" | "savedAt">) {
  await run("readwrite", (s) => s.put({ ...data, version: 1, savedAt: Date.now() }, keyFor(userId)));
}

export async function clearWorkspace(userId: string) {
  await run("readwrite", (s) => s.delete(keyFor(userId)));
}
