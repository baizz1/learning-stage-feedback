"use client";

import { Check, ChevronDown, ClipboardCopy, Copy, History, RotateCcw, Search, Shuffle, Undo2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { analyzeStudentRows, createParentFeedback } from "@/lib/learning-feedback/analysis";
import { copyFeedbackImage } from "@/lib/learning-feedback/clipboard";
import { renderFeedbackImage } from "@/lib/learning-feedback/image";
import type { ParsedLearningWorkbook } from "@/lib/learning-feedback/types";
import { pct, weakCandidates } from "@/lib/comment-studio/facts";
import type { HistoryEntry, StoredComment } from "@/lib/comment-studio/client";
import { renderTemplate } from "@/lib/comment-studio/template";
import { toUnicodeEmoji } from "@/lib/comment-studio/style";
import { pickTemplate, type Group, type StudentView } from "@/lib/comment-studio/workspace";
import { situationKind } from "./GroupBoard";
import { SituationIcon, SwimmingFish } from "./OceanArt";
import { chosenTemplates, type GroupState, type StudentState } from "./types";
import styles from "./CommentStudio.module.css";

type Props = {
  workbook: ParsedLearningWorkbook;
  views: StudentView[];
  groups: Group[];
  groupStates: Record<string, GroupState>;
  library: StoredComment[];
  studentStates: Record<string, StudentState>;
  filterGroup: string | null;
  onFilterGroup: (key: string | null) => void;
  onStudentState: (key: string, patch: Partial<StudentState>) => void;
  weakOverrides: Record<string, string[]>;
  onWeakChange: (key: string, subjects: string[]) => void;
  onResetWeak: (key: string) => void;
  onGoToGroup: (key: string) => void;
  /** 每个学生在“错开范围”内收到过的模板 */
  recentByStudent: Record<string, string[]>;
  history: Record<string, HistoryEntry[]>;
  /** 复制成功后存档；template 是没改过时用的模板 */
  onCopied: (view: StudentView, text: string, template: string | null) => void;
  onUncopied: (view: StudentView) => void;
  onOpenArchive: (query: string) => void;
  /** 老师的整体要求：里面点名要加的句子会补进评语 */
  advice: string;
};

type CommentSource = "template" | "edited" | "loading" | "fallback";

/** 非 https 页面上没有 navigator.clipboard，用老办法兜底 */
async function copyText(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(area);
  if (!ok) throw new Error("浏览器不允许复制，请手动选中文字复制。");
}

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function richHtml(imageSrc: string, text: string) {
  return `<div><img src="${imageSrc}" alt="学情表格"><br>${escapeHtml(text).replace(/\n/g, "<br>")}</div>`;
}

/**
 * 图文一起复制（https 页面用这个）：表格图片先传到服务器（24 小时后自动删），
 * HTML 里写图片地址，粘贴时聊天软件按地址去取图。纯文本里只放评语。
 * 企业微信不认 HTML 里内嵌的 base64 图片，只认图片地址；这种写法已在企业微信和微信实测都能一次粘出图和字。
 * 图片还没传完就先调用 clipboard.write（传 Promise 进去），避免浏览器认为“不是用户点击触发的”。
 */
async function copyRichLinked(image: Promise<Blob>, text: string) {
  const html = image.then(async (blob) => {
    const res = await fetch("/api/clip-images", { method: "POST", body: blob, headers: { "Content-Type": "image/png" } });
    const body = (await res.json().catch(() => ({}))) as { name?: string; error?: string };
    if (!res.ok || !body.name) throw new Error(body.error || "图片上传失败，请重试。");
    return new Blob([richHtml(`${location.origin}/api/clip-images/${body.name}`, text)], { type: "text/html" });
  });
  await navigator.clipboard.write([
    new ClipboardItem({ "text/html": html, "text/plain": new Blob([text], { type: "text/plain" }) }),
  ]);
}

const canCopyLinked = () =>
  typeof window !== "undefined" && window.isSecureContext && typeof navigator.clipboard?.write === "function" && typeof ClipboardItem !== "undefined";

/**
 * 图文一起复制（http 页面的兜底）：图片以 base64 内嵌在 HTML 里。只有微信认，企业微信只会粘出文字。
 * 用 copy 事件写入，http 页面也能用。
 */
function copyRich(imageDataUrl: string, text: string) {
  const html = richHtml(imageDataUrl, text);
  let written = false;
  const onCopy = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData("text/html", html);
    event.clipboardData.setData("text/plain", text);
    event.preventDefault();
    written = true;
  };
  document.addEventListener("copy", onCopy);
  try {
    document.execCommand("copy");
  } finally {
    document.removeEventListener("copy", onCopy);
  }
  if (!written) throw new Error("浏览器不允许复制，请换用 Chrome 或 Edge 再试。");
}

export function StudentList(props: Props) {
  const { views, groups, groupStates, library, studentStates, filterGroup, onFilterGroup } = props;
  const [query, setQuery] = useState("");
  const [copiedFilter, setCopiedFilter] = useState<"all" | "todo" | "done">("all");

  const groupByKey = useMemo(() => new Map(groups.map((g) => [g.key, g])), [groups]);
  const templatesByGroup = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const g of groups) map.set(g.key, chosenTemplates(groupStates[g.key], library, g.key, props.advice));
    return map;
  }, [groups, groupStates, library, props.advice]);

  const visible = views.filter((v) => {
    if (filterGroup && v.key !== filterGroup) return false;
    const copied = Boolean(studentStates[v.facts.studentKey]?.copied);
    if (copiedFilter === "todo" && copied) return false;
    if (copiedFilter === "done" && !copied) return false;
    const q = query.trim();
    return !q || v.facts.studentName.includes(q) || v.facts.studentKey.includes(q);
  });

  return (
    <section className={styles.studentSection}>
      <div className={styles.studentToolbar}>
        <label className={styles.searchBox}>
          <Search size={17} aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜学生名字" aria-label="搜学生名字" />
        </label>
        <select
          className={styles.select}
          value={filterGroup ?? ""}
          onChange={(e) => onFilterGroup(e.target.value || null)}
          aria-label="按情况筛选"
        >
          <option value="">全部情况（{views.length} 人）</option>
          {groups.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}（{g.members.length} 人）
            </option>
          ))}
        </select>
        <div className={styles.segmentedSmall} role="radiogroup" aria-label="按复制状态筛选">
          {(
            [
              ["all", "全部"],
              ["todo", "还没复制"],
              ["done", "已复制"],
            ] as const
          ).map(([key, label]) => (
            <button
              type="button"
              key={key}
              role="radio"
              aria-checked={copiedFilter === key}
              className={copiedFilter === key ? styles.segmentOn : ""}
              onClick={() => setCopiedFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filterGroup && groupByKey.get(filterGroup) ? (
        <p className={styles.filterNote}>
          只看“{groupByKey.get(filterGroup)!.label}”的学生
          <button type="button" className={styles.linkButton} onClick={() => onFilterGroup(null)}>
            看全部
          </button>
        </p>
      ) : null}

      <div className={styles.studentGrid}>
        {visible.map((view) => (
          <StudentCard
            key={view.facts.studentKey}
            {...props}
            view={view}
            group={groupByKey.get(view.key)}
            templates={templatesByGroup.get(view.key) ?? []}
            state={studentStates[view.facts.studentKey]}
          />
        ))}
        {!visible.length ? <p className={styles.emptyList}>没有符合条件的学生。</p> : null}
      </div>
    </section>
  );
}

function StudentCard({
  workbook,
  view,
  group,
  templates,
  state,
  groupStates,
  onStudentState,
  weakOverrides,
  onWeakChange,
  onResetWeak,
  onGoToGroup,
  recentByStudent,
  history,
  onCopied,
  onUncopied,
  onOpenArchive,
}: Props & {
  view: StudentView;
  group: Group | undefined;
  templates: string[];
  state: StudentState | undefined;
}) {
  const { facts } = view;
  const key = facts.studentKey;
  const [flash, setFlash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [weakOpen, setWeakOpen] = useState(false);

  const shift = state?.shift ?? 0;
  const groupState = groupStates[view.key];

  const recent = recentByStudent[key];
  const generated = useMemo(() => {
    const template = pickTemplate(templates, view, shift, recent);
    if (template) return { text: renderTemplate(template, view.values).text, source: "template" as CommentSource, template };
    if (groupState && ["queued", "loading"].includes(groupState.status)) return { text: "", source: "loading" as CommentSource, template: null };
    const analysis = analyzeStudentRows(facts.rows);
    return { text: analysis ? createParentFeedback(analysis) : "", source: "fallback" as CommentSource, template: null };
  }, [templates, view, shift, groupState, facts.rows, recent]);

  const text = state?.edited ?? generated.text;
  const source: CommentSource = state?.edited !== undefined ? "edited" : generated.source;
  const usedTemplate = source === "template" ? generated.template : null;
  const pastCount = history[key]?.length ?? 0;
  const usable = templates.filter((t) => renderTemplate(t, view.values).ok).length;

  const flashTimer = useRef<number | undefined>(undefined);
  const say = (message: string) => {
    setFlash(message);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 2600);
  };

  const doCopyBoth = async () => {
    setBusy(true);
    try {
      const table = renderFeedbackImage({ sourceTitle: workbook.sourceTitle, rows: facts.rows });
      if (canCopyLinked()) await copyRichLinked(table.then((t) => t.blob), toUnicodeEmoji(text));
      else copyRich((await table).dataUrl, toUnicodeEmoji(text));
      onStudentState(key, { copied: true });
      onCopied(view, text, usedTemplate);
      say("已复制图片和评语，去微信或企业微信粘贴吧");
    } catch (error) {
      say((error as Error).message || "复制失败");
    } finally {
      setBusy(false);
    }
  };

  const doCopyText = async () => {
    try {
      await copyText(toUnicodeEmoji(text));
      onStudentState(key, { copied: true });
      onCopied(view, text, usedTemplate);
      say("文字已复制，去微信或企业微信粘贴吧");
    } catch (error) {
      say((error as Error).message);
    }
  };

  /** 只复制图片：放进剪贴板的是真正的图片，微信、企业微信都能粘（需要 https 页面）。只复制图片不算“已复制”，评语还没发 */
  const doCopyImage = async () => {
    setBusy(true);
    try {
      const table = renderFeedbackImage({ sourceTitle: workbook.sourceTitle, rows: facts.rows });
      await copyFeedbackImage(table.then((t) => t.blob));
      say("图片已复制，去微信或企业微信粘贴吧");
    } catch (error) {
      say((error as Error).message || "复制图片失败");
    } finally {
      setBusy(false);
    }
  };

  const weakNames = new Set(view.weak.map((s) => s.subject));
  const canBeWeak = new Set(weakCandidates(facts).map((s) => s.subject));
  const overridden = weakOverrides[key] !== undefined;

  const toggleWeak = (subject: string) => {
    const next = weakNames.has(subject) ? [...weakNames].filter((s) => s !== subject) : [...weakNames, subject];
    onWeakChange(key, next);
    onStudentState(key, { edited: undefined });
  };

  return (
    <article className={`${styles.studentCard} ${state?.copied ? styles.studentCopied : ""}`}>
      <header className={styles.studentHead}>
        <button
          type="button"
          className={styles.nameCopy}
          onClick={async () => {
            try {
              await copyText(facts.studentName);
              say(`已复制姓名“${facts.studentName}”，去微信里搜家长`);
            } catch (error) {
              say((error as Error).message);
            }
          }}
          title="复制姓名，去微信里搜这位家长"
        >
          <h3>{facts.studentName}</h3>
          <Copy size={15} aria-hidden="true" />
        </button>
        {group ? (
          <button type="button" className={styles.groupPill} onClick={() => onGoToGroup(group.key)} title="去看这一类的评语">
            <SituationIcon kind={situationKind(group.signature)} className={styles.pillIcon} />
            {group.label}
          </button>
        ) : null}
        {state?.copied ? (
          <button
            type="button"
            className={styles.copiedBadge}
            onClick={() => {
              onStudentState(key, { copied: false });
              onUncopied(view);
            }}
            title="点一下改回“没复制”"
          >
            <Check size={14} aria-hidden="true" /> 已复制
          </button>
        ) : null}
      </header>

      {facts.subjects.length && view.signature.watch !== "none" && weakOpen ? (
        <div className={styles.weakRow}>
          <span>重点说哪科：</span>
          {facts.subjects.map((s) => {
            const enabled = canBeWeak.has(s.subject);
            const on = weakNames.has(s.subject);
            return (
              <button
                type="button"
                key={s.subject}
                className={`${styles.weakChip} ${on ? styles.weakChipOn : ""}`}
                disabled={!enabled}
                aria-pressed={on}
                onClick={() => toggleWeak(s.subject)}
                title={
                  enabled
                    ? s.weakReason ?? `${s.subject}：出门测 ${pct(s.exitAvg)}，班级 ${pct(s.classAvg)}`
                    : "这一科没有出门测数据，没法单独点评"
                }
              >
                {s.subject}
                {s.exitAvg !== null ? <small>{pct(s.exitAvg)}</small> : null}
              </button>
            );
          })}
          {overridden ? (
            <button type="button" className={styles.textButton} onClick={() => onResetWeak(key)}>
              <RotateCcw size={14} aria-hidden="true" /> 恢复系统建议
            </button>
          ) : null}
        </div>
      ) : null}

      {source === "loading" ? (
        <div className={styles.studentLoading}>
          <SwimmingFish className={styles.tinyFish} /> AI 正在写这一类学生的评语，稍等一下…
        </div>
      ) : (
        <textarea
          className={styles.commentArea}
          spellCheck={false}
          value={text}
          rows={Math.min(9, Math.max(4, Math.ceil([...text].length / 34)))}
          onChange={(e) => onStudentState(key, { edited: e.target.value })}
          aria-label={`${facts.studentName}的评语`}
        />
      )}

      {source === "fallback" && group ? (
        <p className={styles.fallbackNote}>
          这一类还没选评语，先用了系统自带的写法。
          <button type="button" className={styles.linkButton} onClick={() => onGoToGroup(group.key)}>
            去挑一条 →
          </button>
        </p>
      ) : null}

      <div className={styles.studentActions}>
        <button type="button" className={styles.primaryButton} onClick={doCopyBoth} disabled={!text || busy || source === "loading"}>
          <ClipboardCopy size={16} aria-hidden="true" /> {busy ? "正在生成…" : "复制图片+文字"}
        </button>
        <button type="button" className={styles.textButton} onClick={doCopyImage} disabled={!text || busy || source === "loading"}>
          复制图片
        </button>
        <button type="button" className={styles.textButton} onClick={doCopyText} disabled={!text || source === "loading"}>
          复制文字
        </button>
        {source !== "edited" ? (
          <button
            type="button"
            className={styles.textButton}
            disabled={usable < 2}
            title={usable < 2 ? "这一类只选了 1 条评语；在①里多选几条就能换" : undefined}
            onClick={() => onStudentState(key, { shift: shift + 1 })}
          >
            <Shuffle size={15} aria-hidden="true" /> 换一种说法
          </button>
        ) : (
          <button type="button" className={styles.textButton} onClick={() => onStudentState(key, { edited: undefined })}>
            <Undo2 size={15} aria-hidden="true" /> 撤销我的修改
          </button>
        )}
        {facts.subjects.length && view.signature.watch !== "none" ? (
          <button type="button" className={styles.textButton} onClick={() => setWeakOpen(!weakOpen)} aria-expanded={weakOpen}>
            <ChevronDown size={15} aria-hidden="true" className={weakOpen ? styles.rotated : ""} />
            {overridden ? "重点科目（已调整）" : "调整重点科目"}
          </button>
        ) : null}
        {pastCount ? (
          <button type="button" className={styles.textButton} onClick={() => onOpenArchive(facts.studentName)} title="看以前发给这位家长的评语">
            <History size={15} aria-hidden="true" /> 以前的（{pastCount}）
          </button>
        ) : null}
        {flash ? (
          <span className={styles.flash} role="status">
            {flash}
          </span>
        ) : null}
      </div>

    </article>
  );
}
