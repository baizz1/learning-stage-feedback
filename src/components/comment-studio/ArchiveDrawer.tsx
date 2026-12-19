"use client";

import { Archive, ChevronLeft, ClipboardCopy, Search, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { parseSignatureKey, signatureLabel } from "@/lib/comment-studio/facts";
import { toUnicodeEmoji } from "@/lib/comment-studio/style";
import {
  deleteBatch,
  fetchBatches,
  fetchBatchSends,
  searchArchive,
  type BatchSummary,
  type SendRecord,
} from "@/lib/comment-studio/client";
import { WhaleBuddy } from "./OceanArt";
import styles from "./CommentStudio.module.css";

type Props = {
  open: boolean;
  onClose: () => void;
  /** 打开时直接搜这个学生 */
  initialQuery?: string;
  /** 正在做的这一次，不让删 */
  currentBatchId: string | null;
};

const dateText = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};

const label = (key: string) => {
  const sig = parseSignatureKey(key);
  return sig ? signatureLabel(sig) : "";
};

async function copy(text: string) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  document.body.removeChild(area);
}

export function ArchiveDrawer({ open, onClose, initialQuery, currentBatchId }: Props) {
  const [batches, setBatches] = useState<BatchSummary[] | null>(null);
  const [batch, setBatch] = useState<BatchSummary | null>(null);
  const [sends, setSends] = useState<SendRecord[] | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SendRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBatch(null);
    setSends(null);
    setConfirming(false);
    setQuery(initialQuery ?? "");
    fetchBatches()
      .then(setBatches)
      .catch((e) => setError((e as Error).message));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, initialQuery]);

  // 搜学生：输入停一下再查
  useEffect(() => {
    const q = query.trim();
    if (!open || !q) {
      setResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      searchArchive(q)
        .then(setResults)
        .catch((e) => setError((e as Error).message));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  const openBatch = (b: BatchSummary) => {
    setBatch(b);
    setSends(null);
    setConfirming(false);
    fetchBatchSends(b.id)
      .then(setSends)
      .catch((e) => setError((e as Error).message));
  };

  const removeBatch = async (b: BatchSummary) => {
    try {
      await deleteBatch(b.id);
      setBatches((prev) => (prev ?? []).filter((x) => x.id !== b.id));
      setBatch(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className={`${styles.drawerRoot} ${open ? styles.drawerOpen : ""}`} aria-hidden={!open}>
      <div className={styles.drawerShade} onClick={onClose} />
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label="存档">
        <header className={styles.drawerHead}>
          <Archive className={styles.drawerIconSmall} aria-hidden="true" />
          <div>
            <h2>存档</h2>
            <p>复制给家长的评语都会存在这里，只有你自己看得到。写新评语时会参考最近几次，避免写得一样。</p>
          </div>
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label="关闭存档">
            <X size={20} />
          </button>
        </header>

        <label className={styles.searchBox}>
          <Search size={17} aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜学生名字，看他/她历次收到的评语" aria-label="搜学生" />
        </label>
        {error ? <p className={styles.errorText}>{error}</p> : null}

        <div className={styles.drawerBody}>
          {results ? (
            <>
              <p className={styles.archiveCount}>找到 {results.length} 条</p>
              {results.map((s) => (
                <SendItem key={s.id} send={s} title={s.studentName} meta={`${dateText(s.createdAt)} · ${s.batchFileName ?? ""}`} />
              ))}
            </>
          ) : batch ? (
            <>
              <div className={styles.archiveBatchHead}>
                <button type="button" className={styles.textButton} onClick={() => setBatch(null)}>
                  <ChevronLeft size={16} aria-hidden="true" /> 全部存档
                </button>
                {batch.id !== currentBatchId ? (
                  confirming ? (
                    <span>
                      <span className={styles.confirmText}>删掉这次的 {batch.sentCount} 条？</span>
                      <button type="button" className={styles.dangerButton} onClick={() => removeBatch(batch)}>
                        确定删除
                      </button>
                      <button type="button" className={styles.textButton} onClick={() => setConfirming(false)}>
                        不删了
                      </button>
                    </span>
                  ) : (
                    <button type="button" className={styles.textButton} onClick={() => setConfirming(true)}>
                      <Trash2 size={15} aria-hidden="true" /> 删除这次
                    </button>
                  )
                ) : null}
              </div>
              <h3 className={styles.archiveTitle}>
                {dateText(batch.createdAt)} · {batch.fileName}
              </h3>
              {(sends ?? []).map((s) => (
                <SendItem key={s.id} send={s} title={s.studentName} meta={label(s.signatureKey)} />
              ))}
            </>
          ) : batches && !batches.length ? (
            <div className={styles.emptyCard}>
              <WhaleBuddy className={styles.emptyWhale} />
              <p>
                还没有存档。
                <br />
                在“逐个发给家长”里复制评语后，就会自动存到这里。
              </p>
            </div>
          ) : (
            (batches ?? []).map((b) => (
              <button type="button" key={b.id} className={styles.archiveBatch} onClick={() => openBatch(b)}>
                <strong>{dateText(b.createdAt)}</strong>
                <span>
                  {b.fileName}
                  {b.purpose ? ` · ${b.purpose}` : ""}
                </span>
                <em>
                  发了 {b.sentCount}/{b.studentCount} 人{b.id === currentBatchId ? " · 正在做" : ""}
                </em>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}

function SendItem({ send, title, meta }: { send: SendRecord; title: string; meta: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <article className={styles.libraryItem}>
      <div className={styles.libraryItemHead}>
        <strong>{title}</strong>
        <button
          type="button"
          className={`${styles.textButton} ${styles.pushRight}`}
          onClick={async () => {
            await copy(toUnicodeEmoji(send.text)).catch(() => undefined);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          <ClipboardCopy size={14} aria-hidden="true" /> {copied ? "已复制" : "复制"}
        </button>
      </div>
      {meta ? <p className={styles.libraryMeta}>{meta}</p> : null}
      <p className={styles.archiveText}>{send.text}</p>
    </article>
  );
}
