"use client";

import { ChevronDown, Wand2 } from "lucide-react";
import { useState } from "react";
import { LENGTH_PRESETS, type LengthPreset } from "@/lib/comment-studio/template";
import { extractRules, ruleText } from "@/lib/comment-studio/teacher-rules";
import { ADVICE_CHIPS, DIFF_WINDOWS, PURPOSE_PRESETS, type DiffWindow, type Settings } from "./types";
import styles from "./CommentStudio.module.css";

type Props = {
  settings: Settings;
  onChange: (settings: Settings) => void;
  /** setup：导入表格后的“要求”步骤；compact：工作区顶部可折叠的一行 */
  variant: "setup" | "compact";
  onRegenerateAll?: () => void;
  /** 比如“28 人以前收到过评语” */
  historyNote?: string;
};

const DIFF_LABELS: Record<DiffWindow, string> = { 0: "不用管", 1: "上一次", 3: "最近 3 次", 5: "最近 5 次" };

export function SettingsPanel({ settings, onChange, variant, onRegenerateAll, historyNote }: Props) {
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const set = (patch: Partial<Settings>) => {
    onChange({ ...settings, ...patch });
    setDirty(true);
  };

  const addAdvice = (chip: string) => {
    if (settings.advice.includes(chip)) return;
    set({ advice: settings.advice.trim() ? `${settings.advice.trim()}；${chip}` : chip });
  };

  const body = (
    <div className={styles.settingsBody}>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>反馈目的</span>
        <div className={styles.chipRow}>
          {PURPOSE_PRESETS.map((p) => (
            <button
              type="button"
              key={p}
              className={`${styles.chip} ${settings.purpose === p ? styles.chipOn : ""}`}
              onClick={() => set({ purpose: p })}
              aria-pressed={settings.purpose === p}
            >
              {p}
            </button>
          ))}
          <input
            className={`${styles.input} ${styles.inlineInput}`}
            value={PURPOSE_PRESETS.includes(settings.purpose) ? "" : settings.purpose}
            maxLength={60}
            onChange={(e) => set({ purpose: e.target.value || PURPOSE_PRESETS[0] })}
            placeholder="或者自己写…"
            aria-label="自己写反馈目的"
          />
        </div>
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor={`advice-${variant}`}>
          给 AI 的建议 <span className={styles.optional}>选填</span>
        </label>
        <textarea
          id={`advice-${variant}`}
          className={styles.textarea}
          rows={2}
          maxLength={500}
          value={settings.advice}
          onChange={(e) => set({ advice: e.target.value })}
          placeholder="比如：这期出门测偏难，70% 以上就算不错；期中前提醒抓紧补课"
        />
        {extractRules(settings.advice).length ? (
          <p className={styles.adviceRules}>
            每条评语都会做到：{extractRules(settings.advice).map((r) => ruleText(r)).join("；")}
          </p>
        ) : null}
        <div className={styles.chipRow}>
          {ADVICE_CHIPS.map((chip) => (
            <button type="button" key={chip} className={`${styles.chip} ${styles.chipAdd}`} onClick={() => addAdvice(chip)}>
              + {chip}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>发给谁</span>
          <div className={styles.segmented} role="radiogroup" aria-label="发送对象">
            <button
              type="button"
              role="radio"
              aria-checked={settings.audience !== "student"}
              className={settings.audience !== "student" ? styles.segmentOn : ""}
              onClick={() => set({ audience: "parent" })}
            >
              发给家长
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.audience === "student"}
              className={settings.audience === "student" ? styles.segmentOn : ""}
              onClick={() => set({ audience: "student" })}
            >
              发给学生
            </button>
          </div>
        </div>

        <div className={styles.field}>
          <span className={styles.fieldLabel}>语气风格</span>
          <div className={styles.segmented} role="radiogroup" aria-label="语气风格">
            <button
              type="button"
              role="radio"
              aria-checked={settings.tone !== "warm"}
              className={settings.tone !== "warm" ? styles.segmentOn : ""}
              onClick={() => set({ tone: "practical" })}
            >
              务实交代
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.tone === "warm"}
              className={settings.tone === "warm" ? styles.segmentOn : ""}
              onClick={() => set({ tone: "warm" })}
              title="带过来人共情鼓励，偶尔穿插简短励志名句"
            >
              走心鼓励 <span className={styles.newBadge}>新</span>
            </button>
          </div>
        </div>
      </div>

      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>评语长度</span>
          <div className={styles.segmented} role="radiogroup" aria-label="评语长度">
            {(Object.keys(LENGTH_PRESETS) as LengthPreset[]).map((key) => (
              <button
                type="button"
                key={key}
                role="radio"
                aria-checked={settings.length === key}
                className={settings.length === key ? styles.segmentOn : ""}
                onClick={() => set({ length: key })}
              >
                {LENGTH_PRESETS[key].label}
                <small>
                  {LENGTH_PRESETS[key].min}–{LENGTH_PRESETS[key].max} 字
                </small>
              </button>
            ))}
          </div>
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>小表情</span>
          <div className={styles.segmented} role="radiogroup" aria-label="小表情">
            {[
              [true, "加一点 👍💪"],
              [false, "不加"],
            ].map(([value, label]) => (
              <button
                type="button"
                key={String(value)}
                role="radio"
                aria-checked={settings.emoji === value}
                className={settings.emoji === value ? styles.segmentOn : ""}
                onClick={() => set({ emoji: value as boolean })}
              >
                {label as string}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>和以前发的评语错开</span>
        <div className={styles.segmented} role="radiogroup" aria-label="和以前发的评语错开">
          {DIFF_WINDOWS.map((value) => (
            <button
              type="button"
              key={value}
              role="radio"
              aria-checked={settings.diffWindow === value}
              className={settings.diffWindow === value ? styles.segmentOn : ""}
              onClick={() => set({ diffWindow: value })}
            >
              {DIFF_LABELS[value]}
            </button>
          ))}
        </div>
        <p className={styles.historyNote}>
          {settings.diffWindow
            ? `每个学生和他/她${DIFF_LABELS[settings.diffWindow]}收到的评语比，开头、结构、结尾都换个说法，家长不会觉得是套话。`
            : "不看以前发过什么。"}
          {historyNote ? ` ${historyNote}` : ""}
        </p>
      </div>
    </div>
  );

  if (variant === "setup") return body;

  const adviceCount = settings.advice.split(/[；;\n]/).filter((s) => s.trim()).length;
  return (
    <section className={`${styles.settingsBar} ${open ? styles.settingsBarOpen : ""}`}>
      <div className={styles.quickToggleBar}>
        <div className={styles.quickGroup}>
          <span className={styles.quickLabel}>发给谁</span>
          <div className={styles.segmented} role="radiogroup" aria-label="快捷切换发送对象">
            <button
              type="button"
              role="radio"
              aria-checked={settings.audience !== "student"}
              className={settings.audience !== "student" ? styles.segmentOn : ""}
              onClick={() => set({ audience: "parent" })}
            >
              发给家长
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.audience === "student"}
              className={settings.audience === "student" ? styles.segmentOn : ""}
              onClick={() => set({ audience: "student" })}
            >
              发给学生 <span className={styles.newBadge}>新</span>
            </button>
          </div>
        </div>

        <div className={styles.quickGroup}>
          <span className={styles.quickLabel}>语气风格</span>
          <div className={styles.segmented} role="radiogroup" aria-label="快捷切换语气风格">
            <button
              type="button"
              role="radio"
              aria-checked={settings.tone !== "warm"}
              className={settings.tone !== "warm" ? styles.segmentOn : ""}
              onClick={() => set({ tone: "practical" })}
            >
              务实交代
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.tone === "warm"}
              className={settings.tone === "warm" ? styles.segmentOn : ""}
              onClick={() => set({ tone: "warm" })}
              title="带过来人共情鼓励，偶尔穿插简短励志名句"
            >
              走心鼓励 <span className={styles.newBadge}>新</span>
            </button>
          </div>
        </div>

        {dirty && onRegenerateAll ? (
          <button
            type="button"
            className={`${styles.primaryButton} ${styles.quickApplyBtn}`}
            onClick={() => {
              onRegenerateAll();
              setDirty(false);
              setOpen(false);
            }}
          >
            <Wand2 size={15} aria-hidden="true" /> 按新设置重写
          </button>
        ) : null}
      </div>

      <button type="button" className={styles.settingsToggle} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          更多要求：<strong>{settings.purpose || "阶段学习反馈"}</strong> · {LENGTH_PRESETS[settings.length].label}
          {settings.emoji ? " · 加表情" : ""}
          {settings.diffWindow ? ` · 和${DIFF_LABELS[settings.diffWindow]}错开` : ""}
          {adviceCount ? ` · ${adviceCount} 条建议` : ""}
        </span>
        <em>{open ? "收起" : "修改"}</em>
        <ChevronDown size={18} className={open ? styles.rotated : ""} aria-hidden="true" />
      </button>
      {open ? (
        <>
          {body}
          {onRegenerateAll ? (
            <div className={styles.settingsFooter}>
              <span>改完后点右边按钮，AI 写的评语会按新要求重写（评语库里的不变）。</span>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={!dirty}
                onClick={() => {
                  onRegenerateAll();
                  setDirty(false);
                  setOpen(false);
                }}
              >
                <Wand2 size={16} aria-hidden="true" /> 按新要求重写
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
