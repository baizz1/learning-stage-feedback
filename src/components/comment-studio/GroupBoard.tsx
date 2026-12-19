"use client";

import {
  Check,
  ChevronLeft,
  ChevronRight,
  PencilLine,
  RotateCcw,
  Star,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type PerfStatus, type Signature } from "@/lib/comment-studio/facts";
import { saveComment, type StoredComment } from "@/lib/comment-studio/client";
import { allowedSlots, fromEditableText, OPTIONAL_SLOT_KEYS, toEditableText, type SlotDef } from "@/lib/comment-studio/slots";
import { validateTeacherEdit } from "@/lib/comment-studio/template";
import { applyRules, extractRules, ruleText, type TeacherRule } from "@/lib/comment-studio/teacher-rules";
import type { Group } from "@/lib/comment-studio/workspace";
import { SituationIcon, SwimmingFish, WhaleBuddy } from "./OceanArt";
import { RenderedText } from "./TemplateView";
import { FEEDBACK_CHIPS, libraryCandidates, type Candidate, type GroupState, type Settings } from "./types";
import styles from "./CommentStudio.module.css";

type Props = {
  groups: Group[];
  groupStates: Record<string, GroupState>;
  library: StoredComment[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  settings: Settings;
  aiReady: boolean;
  onUpdateGroup: (key: string, patch: Partial<GroupState> | ((s: GroupState) => GroupState)) => void;
  onRegenerate: (key: string, feedback?: string) => void;
  onAiTweak: (key: string, candidate: Candidate, instruction: string) => Promise<void>;
  onLibraryChange: (library: StoredComment[]) => void;
  onMarkUsed: (savedId: string) => void;
  onViewStudents: (key: string) => void;
};

export function situationKind(sig: Signature) {
  const map: Record<PerfStatus, "strong" | "steady" | "weak" | "noexit"> = {
    strong: "strong",
    steady: "steady",
    weak1: "weak",
    weak2: "weak",
    noexit: "noexit",
  };
  return sig.perf ? map[sig.perf] : "absent";
}

function statusText(state: GroupState | undefined) {
  if (!state) return { text: "准备中", tone: "muted" };
  if (state.status === "loading" || state.status === "queued") return { text: "AI 正在写", tone: "busy" };
  if (state.status === "error" && !state.chosen.length) return { text: "需要处理", tone: "warn" };
  if (!state.chosen.length) return { text: "待挑选", tone: "warn" };
  if (state.chosen.every((id) => id.startsWith("lib:"))) return { text: "用评语库", tone: "done" };
  return { text: state.autoChosen ? "AI 已写好" : "已选定", tone: "done" };
}

export function GroupBoard(props: Props) {
  const { groups, groupStates, selectedKey, onSelect } = props;
  const selected = groups.find((g) => g.key === selectedKey) ?? groups[0];
  if (!selected) return null;

  return (
    <div className={styles.board}>
      <aside className={styles.groupList} aria-label="学生情况分组">
        {groups.map((g) => {
          const status = statusText(groupStates[g.key]);
          return (
            <button
              type="button"
              key={g.key}
              className={`${styles.groupItem} ${g.key === selected.key ? styles.groupItemOn : ""}`}
              onClick={() => onSelect(g.key)}
              aria-current={g.key === selected.key}
            >
              <SituationIcon kind={situationKind(g.signature)} className={styles.situationIcon} />
              <span className={styles.groupItemText}>
                <strong>{g.label}</strong>
                <small>{g.members.length} 名学生</small>
              </span>
              <span className={`${styles.statusTag} ${styles[`tone_${status.tone}`]}`}>
                {status.tone === "busy" ? <SwimmingFish className={styles.tinyFish} /> : null}
                {status.text}
              </span>
            </button>
          );
        })}
      </aside>
      <GroupDetail key={selected.key} {...props} group={selected} state={groupStates[selected.key]} />
    </div>
  );
}

function GroupDetail({
  group,
  state,
  library,
  settings,
  aiReady,
  onUpdateGroup,
  onRegenerate,
  onAiTweak,
  onLibraryChange,
  onMarkUsed,
  onViewStudents,
}: Props & { group: Group; state: GroupState | undefined }) {
  const [previewIndex, setPreviewIndex] = useState(0);
  const detailRef = useRef<HTMLElement>(null);
  const [feedback, setFeedback] = useState("");
  const preview = group.members[Math.min(previewIndex, group.members.length - 1)];

  useEffect(() => setPreviewIndex(0), [group.key]);

  const candidates: Candidate[] = [...libraryCandidates(library, group.key), ...(state?.candidates ?? [])];
  const chosen = new Set(state?.chosen ?? []);
  const loading = state?.status === "loading" || state?.status === "queued";
  // 老师点名要加的句子（整体要求 + 这一类的意见），预览和复制时都补上
  const rules = extractRules(settings.advice, state?.feedback);

  const toggleChoose = (candidate: Candidate) => {
    onUpdateGroup(group.key, (s) => {
      const on = s.chosen.includes(candidate.id);
      const next = on ? s.chosen.filter((id) => id !== candidate.id) : [...s.chosen, candidate.id];
      return { ...s, chosen: next, autoChosen: false };
    });
    if (candidate.savedId && !chosen.has(candidate.id)) onMarkUsed(candidate.savedId);
  };

  const names = group.members.slice(0, 6).map((m) => m.facts.shortName || m.facts.studentName);

  return (
    <section className={styles.groupDetail}>
      <header className={styles.detailHeader}>
        <SituationIcon kind={situationKind(group.signature)} className={styles.detailIcon} />
        <div>
          <h2>{group.label}</h2>
          <button type="button" className={styles.linkButton} onClick={() => onViewStudents(group.key)}>
            <Users size={15} aria-hidden="true" /> {names.join("、")}
            {group.members.length > names.length ? ` 等 ${group.members.length} 人` : ""} · 去逐个复制 →
          </button>
        </div>
      </header>

      <div className={styles.previewBar}>
        <span>代入学生预览</span>
        <div className={styles.previewSwitch}>
          <button
            type="button"
            aria-label="上一个学生"
            onClick={() => setPreviewIndex((i) => (i - 1 + group.members.length) % group.members.length)}
          >
            <ChevronLeft size={16} />
          </button>
          <strong>{preview.facts.studentName}</strong>
          <button type="button" aria-label="下一个学生" onClick={() => setPreviewIndex((i) => (i + 1) % group.members.length)}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className={styles.loadingCard}>
          <SwimmingFish className={styles.bigFish} />
          <div>
            <strong>AI 正在为这一类学生写评语…</strong>
            <small>一般 15–30 秒</small>
          </div>
        </div>
      ) : null}

      {state?.status === "error" && state.error ? (
        <div className={styles.errorCard}>
          <WhaleBuddy className={styles.errorWhale} happy={false} />
          <div>
            <strong>{state.error}</strong>
            {aiReady ? (
              <button type="button" className={styles.primaryButton} onClick={() => onRegenerate(group.key)}>
                <RotateCcw size={16} aria-hidden="true" /> 再试一次
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className={styles.candidateList}>
        {candidates.map((candidate) => (
          <CandidateCard
            key={candidate.id}
            candidate={candidate}
            group={group}
            preview={preview}
            rules={rules}
            chosen={chosen.has(candidate.id)}
            settings={settings}
            aiReady={aiReady}
            onAiTweak={(instruction) => onAiTweak(group.key, candidate, instruction)}
            onToggle={() => toggleChoose(candidate)}
            onSaved={(saved) => {
              onLibraryChange([...library.filter((c) => c.id !== saved.id), saved]);
              // 存进评语库后，这条以评语库的身份出现，避免重复显示
              onUpdateGroup(group.key, (s) => ({
                ...s,
                candidates: s.candidates.filter((c) => c.id !== candidate.id),
                chosen: s.chosen.map((id) => (id === candidate.id ? `lib:${saved.id}` : id)),
              }));
            }}
            onEdited={(text) =>
              onUpdateGroup(group.key, (s) => {
                const edited: Candidate = {
                  id: `e${Date.now().toString(36)}`,
                  text,
                  angle: "您改过的版本",
                  source: "edited",
                };
                const wasChosen = s.chosen.includes(candidate.id);
                return {
                  ...s,
                  candidates: [edited, ...s.candidates.filter((c) => c.id !== candidate.id || candidate.source === "library")],
                  chosen: wasChosen
                    ? [...s.chosen.filter((id) => id !== candidate.id), edited.id]
                    : [...s.chosen, edited.id],
                  autoChosen: false,
                };
              })
            }
          />
        ))}
        {!candidates.length && !loading && state?.status !== "error" ? (
          <div className={styles.emptyCard}>
            <WhaleBuddy className={styles.emptyWhale} />
            <p>还没有评语，点下面的按钮让 AI 写几条。</p>
          </div>
        ) : null}
      </div>

      <div className={styles.feedbackBox}>
        <label htmlFor={`fb-${group.key}`}>
          <Wand2 size={17} aria-hidden="true" /> {state?.feedback ? "还有要改的？接着说" : "不满意？告诉 AI 哪里要改"}
        </label>
        {state?.feedback || rules.length ? (
          <div className={styles.standingNote}>
            {state?.feedback ? (
              <>
                <p>
                  <b>你提过的意见</b>这一类以后每次重写都照着来，比其他要求都优先
                </p>
                <ul>
                  {state.feedback.split("；").map((item) => (
                    <li key={item}>
                      <span>{item}</span>
                      <button
                        type="button"
                        className={styles.iconButton}
                        aria-label={`去掉意见：${item}`}
                        title="去掉这条意见"
                        onClick={() =>
                          onUpdateGroup(group.key, (s) => ({
                            ...s,
                            feedback: s.feedback
                              .split("；")
                              .filter((x) => x !== item)
                              .join("；"),
                          }))
                        }
                      >
                        <X size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {rules.length ? (
              <p className={styles.ruleLine}>
                <Check size={15} aria-hidden="true" />
                <span>
                  每条评语都会做到：{rules.map((r) => ruleText(r)).join("；")}
                  {rules.some((r) => r.position !== "forbid") ? "（AI 没写到的，程序会自动补上）" : ""}
                </span>
              </p>
            ) : null}
          </div>
        ) : null}
        <textarea
          id={`fb-${group.key}`}
          className={styles.textarea}
          rows={2}
          maxLength={300}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="比如：开头太客套了；多说说怎么补那一讲；语气再温和一点"
        />
        <div className={styles.feedbackActions}>
          <div className={styles.chipRow}>
            {FEEDBACK_CHIPS.map((chip) => (
              <button
                type="button"
                key={chip}
                className={`${styles.chip} ${styles.chipAdd}`}
                onClick={() => setFeedback((f) => (f.includes(chip) ? f : f ? `${f}；${chip}` : chip))}
              >
                + {chip}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={loading || !aiReady}
            title={aiReady ? undefined : "服务器还没有配置 AI"}
            onClick={() => {
              onRegenerate(group.key, feedback.trim());
              setFeedback("");
              detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            <Wand2 size={16} aria-hidden="true" />{" "}
            {loading ? "AI 正在重写中…" : feedback.trim() || state?.feedback ? "按意见重新写 3 条" : "再写 3 条"}
          </button>
        </div>
      </div>
    </section>
  );
}

function CandidateCard({
  candidate,
  group,
  preview,
  rules,
  chosen,
  settings,
  aiReady,
  onAiTweak,
  onToggle,
  onSaved,
  onEdited,
}: {
  candidate: Candidate;
  group: Group;
  preview: Group["members"][number];
  rules: TeacherRule[];
  chosen: boolean;
  settings: Settings;
  aiReady: boolean;
  onAiTweak: (instruction: string) => Promise<void>;
  onToggle: () => void;
  onSaved: (saved: StoredComment) => void;
  onEdited: (text: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tweaking, setTweaking] = useState(false);
  const [tweakInput, setTweakInput] = useState("");
  const [tweakBusy, setTweakBusy] = useState(false);
  const [tweakError, setTweakError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const runTweak = async () => {
    const q = tweakInput.trim();
    if (!q || tweakBusy) return;
    setTweakBusy(true);
    setTweakError(null);
    try {
      await onAiTweak(q);
      setTweaking(false);
      setTweakInput("");
    } catch (error) {
      setTweakError((error as Error).message || "微调失败，请重试");
    } finally {
      setTweakBusy(false);
    }
  };

  const startEdit = () => {
    setDraft(toEditableText(applyRules(candidate.text, rules)));
    setIssues([]);
    setEditing(true);
  };

  const insertSlot = (slot: SlotDef) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const before = draft.slice(0, start);
    const after = draft.slice(end);
    const openBrackets = (before.match(/\[\[/g) ?? []).length - (before.match(/\]\]/g) ?? []).length;
    const token = `{${slot.label}}`;
    const wrapOptional = OPTIONAL_SLOT_KEYS.has(slot.key) && openBrackets <= 0;
    const snippet = wrapOptional ? `[[${token}]]` : token;
    const nextCursor = start + (wrapOptional ? 2 + token.length : token.length);
    setDraft(`${before}${snippet}${after}`);
    setIssues([]);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const finishEdit = () => {
    const text = fromEditableText(draft.trim());
    const problems = validateTeacherEdit(text, {
      signature: group.signature,
      members: group.members.map((m) => m.values),
    });
    if (problems.length) {
      setIssues(problems);
      return;
    }
    onEdited(text);
    setEditing(false);
  };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      onSaved(
        await saveComment({
          text: candidate.text,
          signatureKey: group.key,
          purpose: settings.purpose,
          title: `${group.label}${settings.purpose ? ` · ${settings.purpose}` : ""}`,
        }),
      );
    } catch (error) {
      setSaveError((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className={`${styles.candidate} ${chosen ? styles.candidateOn : ""}`}>
      {candidate.source !== "ai" ? (
        <div className={styles.candidateTop}>
          <span className={`${styles.sourceTag} ${candidate.source === "library" ? styles.sourceLibrary : ""}`}>
            {candidate.source === "library" ? <Star size={13} aria-hidden="true" /> : null}
            {candidate.source === "library" ? "评语库" : "改过的"}
          </span>
        </div>
      ) : null}

      {editing ? (
        <div className={styles.editor}>
          <textarea
            ref={textareaRef}
            className={styles.textarea}
            rows={7}
            spellCheck={false}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (issues.length) setIssues([]);
            }}
          />
          <div className={styles.slotPalette}>
            <span>在光标处插入数据：</span>
            {allowedSlots(group.signature).map((slot) => (
              <button type="button" key={slot.key} className={styles.slotPill} onClick={() => insertSlot(slot)} title={slot.meaning}>
                {slot.label}
              </button>
            ))}
          </div>
          <p className={styles.editorHint}>
            可以自由修改文字、时间或数字；{"{名字}"} 这类花括号内容会自动换成每个学生的数据，[[ ]] 里的句子在没有数据时会自动省略。
          </p>
          <div className={styles.editorPreview}>
            <span className={styles.editorPreviewLabel}>实时预览（以 {preview.facts.studentName} 为例）</span>
            <RenderedText template={applyRules(fromEditableText(draft), rules)} values={preview.values} />
          </div>
          {issues.length ? (
            <ul className={styles.issueList}>
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          ) : null}
          <div className={styles.candidateActions}>
            <button type="button" className={styles.primaryButton} onClick={finishEdit}>
              <Check size={16} aria-hidden="true" /> 改好了
            </button>
            <button type="button" className={styles.ghostButton} onClick={() => setEditing(false)}>
              取消
            </button>
          </div>
        </div>
      ) : (
        <RenderedText template={applyRules(candidate.text, rules)} values={preview.values} />
      )}

      {!editing ? (
        <div className={styles.candidateActions}>
          <button type="button" className={chosen ? styles.chosenButton : styles.primaryButton} onClick={onToggle} aria-pressed={chosen}>
            <Check size={16} aria-hidden="true" /> {chosen ? "使用中" : "用这条"}
          </button>
          {candidate.source === "library" ? (
            <span className={styles.savedNote}>
              <Star size={14} aria-hidden="true" /> 已在评语库
            </span>
          ) : (
            <button type="button" className={styles.ghostButton} onClick={save} disabled={saving}>
              <Star size={16} aria-hidden="true" /> {saving ? "正在存…" : "存入评语库"}
            </button>
          )}
          {aiReady ? (
            <button
              type="button"
              className={styles.textButton}
              onClick={() => {
                setTweaking((v) => !v);
                setTweakError(null);
              }}
            >
              <Wand2 size={15} aria-hidden="true" /> AI 微调
            </button>
          ) : null}
          <button
            type="button"
            className={styles.textButton}
            onClick={() => {
              setTweaking(false);
              startEdit();
            }}
          >
            <PencilLine size={15} aria-hidden="true" /> 手动改
          </button>
        </div>
      ) : null}
      {!editing && tweaking ? (
        <div className={styles.tweakBox}>
          <div className={styles.tweakRow}>
            <input
              type="text"
              className={styles.input}
              maxLength={200}
              disabled={tweakBusy}
              value={tweakInput}
              onChange={(e) => setTweakInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void runTweak();
                }
              }}
              placeholder="告诉 AI 怎么微调这一条，例如：语气更走心一点 / 结尾加一句周日8点前补交 / 加一句励志名句"
            />
            <button type="button" className={styles.primaryButton} disabled={tweakBusy || !tweakInput.trim()} onClick={() => void runTweak()}>
              <Wand2 size={15} aria-hidden="true" /> {tweakBusy ? "微调中…" : "让 AI 改这条"}
            </button>
            <button type="button" className={styles.ghostButton} disabled={tweakBusy} onClick={() => setTweaking(false)}>
              取消
            </button>
          </div>
          {tweakError ? <p className={styles.errorText}>{tweakError}</p> : null}
        </div>
      ) : null}
      {saveError ? <p className={styles.errorText}>{saveError}</p> : null}
    </article>
  );
}
