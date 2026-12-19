import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./db";

/**
 * 复制用的临时图片。
 * 有些聊天软件（比如企业微信）粘贴图文时不认 HTML 里内嵌的 base64 图片，只会按地址去下载图片。
 * 所以复制前先把图片传到这里，HTML 里写图片地址。文件名是随机的，24 小时后自动删除。
 */
const KEEP_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 8 * 1024 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const CLIP_FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/;

function dir() {
  const d = path.join(dataDir(), "clip-images");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function cleanup() {
  const d = dir();
  const now = Date.now();
  for (const name of fs.readdirSync(d)) {
    if (!CLIP_FILE_RE.test(name)) continue;
    const file = path.join(d, name);
    try {
      if (now - fs.statSync(file).mtimeMs > KEEP_MS) fs.rmSync(file, { force: true });
    } catch {
      /* 并发删除等情况忽略 */
    }
  }
}

export class ClipImageError extends Error {}

export function saveClipImage(data: Buffer) {
  if (data.length === 0 || data.length > MAX_BYTES) throw new ClipImageError("图片大小不对。");
  if (!data.subarray(0, 8).equals(PNG_MAGIC)) throw new ClipImageError("只接受 PNG 图片。");
  cleanup();
  const name = `${randomUUID()}.png`;
  fs.writeFileSync(path.join(dir(), name), data);
  return name;
}

export function readClipImage(name: string): Buffer | null {
  if (!CLIP_FILE_RE.test(name)) return null;
  const file = path.join(dir(), name);
  try {
    if (Date.now() - fs.statSync(file).mtimeMs > KEEP_MS) return null;
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}
