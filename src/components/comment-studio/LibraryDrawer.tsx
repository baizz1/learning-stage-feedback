"use client";

import { Check, PencilLine, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { parseSignatureKey, signatureLabel } from "@/lib/comment-studio/facts";
import { deleteSavedComment, updateSavedComment, type StoredComment } from "@/lib/comment-studio/client";
import { fromEditableText, toEditableText } from "@/lib/comment-studio/slots";
import { validateTemplate } from "@/lib/comment-studio/template";
import type { Group } from "@/lib/comment-studio/workspace";
import { situationKind } from "./GroupBoard";
import { Lighthouse, SituationIcon, WhaleBuddy } from "./OceanArt";
import { TemplateText } from "./TemplateView";
import styles from "./CommentStudio.module.css";

type Props = {
  open: boolean;
  onClose: () => void;
  library: StoredComment[];
  onLibraryChange: (library: StoredComment[]) => void;
  groups: Group[];
};

const dateText = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};

export function LibraryDrawer({ open, onClose, library, onLibraryChange, groups }: Props) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const sections = useMemo(() => {
    const q = query.trim();
    const filtered = library.filter((c) => !q || c.title.includes(q) || c.text.includes(q) || c.purpose.includes(q));
    const map = new Map<string, StoredComment[]>();
    for (const c of filtered) map.set(c.signatureKey, [...(map.get(c.signatureKey) ?? []), c]);
    const inSheet = new Map(groups.map((g) => [g.key, g]));
    return [...map.entries()]
      .map(([key, items]) => ({ key, items, sig: parseSignatureKey(key), group: inSheet.get(key) }))
      .sort((a, b) => (b.group?.members.length ?? -1) - (a.group?.members.length ?? -1));
  }, [library, query, groups]);

  const replace = (comment: StoredComment) => onLibraryChange(library.map((c) => (c.id === comment.id ? comment : c)));

  return (
    <div className={`${styles.drawerRoot} ${open ? styles.drawerOpen : ""}`} aria-hidden={!open}>
      <div className={styles.drawerShade} onClick={onClose} />
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label="评语库">
        <header className={styles.drawerHead}>
          <Lighthouse className={styles.drawerIcon} />
          <div>
            <h2>评语库</h2>
            <p>存下来的评语会自动用在下次表格里同一类情况的学生上。</p>
          </div>
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label="关闭评语库">
            <X size={20} />
          </button>
        </header>

        {library.length ? (
          <label className={styles.searchBox}>
            <Search size={17} aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜标题或评语内容" aria-label="搜评语" />
          </label>
        ) : null}

        <div className={styles.drawerBody}>
          {!library.length ? (
            <div className={styles.emptyCard}>
              <WhaleBuddy className={styles.emptyWhale} />
              <p>
                还没有存过评语。
                <br />
                在“按情况挑评语”里看到满意的，点“存入评语库”就行。
              </p>
            </div>
          ) : null}
          {sections.map((section) => (
            <section key={section.key} className={styles.librarySection}>
              <h3>
                {section.sig ? <SituationIcon kind={situationKind(section.sig)} className={styles.pillIcon} /> : null}
                {section.sig ? signatureLabel(section.sig) : section.key}
                {section.group ? (
                  <span className={styles.inSheet}>这张表里有 {section.group.members.length} 人</span>
                ) : null}
              </h3>
              {section.items.map((comment) => (
                <LibraryItem
                  key={comment.id}
                  comment={comment}
                  group={section.group}
                  onChange={replace}
                  onDelete={() => onLibraryChange(library.filter((c) => c.id !== comment.id))}
                />
              ))}
            </section>
          ))}
        </div>
      </aside>
    </div>
  );
}

function LibraryItem({
  comment,
  group,
  onChange,
  onDelete,
}: {
  comment: StoredComment;
  group: Group | undefined;
  onChange: (c: StoredComment) => void;
  onDelete: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(comment.title);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const run = async (task: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const saveTitle = () =>
    run(async () => {
      if (title.trim() && title.trim() !== comment.title) onChange(await updateSavedComment(comment.id, { title: title.trim() }));
      setRenaming(false);
    });

  const saveText = () =>
    run(async () => {
      const text = fromEditableText(draft.trim());
      const sig = parseSignatureKey(comment.signatureKey);
      if (sig) {
        const issues = validateTemplate(text, {
          signature: sig,
          members: group ? group.members.map((m) => m.values) : [],
          length: "medium",
        }).filter((p) => !p.includes("太短") && !p.includes("太长"));
        if (issues.length) throw new Error(issues.join("；"));
      }
      onChange(await updateSavedComment(comment.id, { text }));
      setEditing(false);
    });

  const remove = () =>
    run(async () => {
      await deleteSavedComment(comment.id);
      onDelete();
    });

  return (
    <article className={styles.libraryItem}>
      <div className={styles.libraryItemHead}>
        {renaming ? (
          <form
            className={styles.renameForm}
            onSubmit={(e) => {
              e.preventDefault();
              void saveTitle();
            }}
          >
            <input className={styles.input} value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} autoFocus />
            <button type="submit" className={styles.iconButton} aria-label="保存标题" disabled={saving}>
              <Check size={17} />
            </button>
          </form>
        ) : (
          <button type="button" className={styles.titleButton} onClick={() => setRenaming(true)} title="点击改名">
            {comment.title}
          </button>
        )}
      </div>
      <p className={styles.libraryMeta}>
        {comment.purpose ? `${comment.purpose} · ` : ""}
        {comment.useCount ? `用过 ${comment.useCount} 次 · ` : "还没用过 · "}
        {dateText(comment.lastUsedAt ?? comment.updatedAt)}
        {comment.lastUsedAt ? "用过" : "保存"}
      </p>

      {editing ? (
        <>
          <textarea className={styles.textarea} rows={6} spellCheck={false} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <p className={styles.editorHint}>花括号里的内容会换成每个学生的数据，请保留括号。</p>
        </>
      ) : (
        <TemplateText template={comment.text} />
      )}

      {error ? <p className={styles.errorText}>{error}</p> : null}

      <div className={styles.candidateActions}>
        {editing ? (
          <>
            <button type="button" className={styles.primaryButton} onClick={saveText} disabled={saving}>
              <Check size={16} aria-hidden="true" /> 保存修改
            </button>
            <button type="button" className={styles.ghostButton} onClick={() => setEditing(false)}>
              取消
            </button>
          </>
        ) : confirming ? (
          <>
            <span className={styles.confirmText}>删掉后不能恢复，确定吗？</span>
            <button type="button" className={styles.dangerButton} onClick={remove} disabled={saving}>
              确定删除
            </button>
            <button type="button" className={styles.ghostButton} onClick={() => setConfirming(false)}>
              不删了
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => {
                setDraft(toEditableText(comment.text));
                setEditing(true);
              }}
            >
              <PencilLine size={15} aria-hidden="true" /> 改文字
            </button>
            <button type="button" className={styles.textButton} onClick={() => setConfirming(true)}>
              <Trash2 size={15} aria-hidden="true" /> 删除
            </button>
          </>
        )}
      </div>
    </article>
  );
}
