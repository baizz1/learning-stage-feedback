import type { LengthPreset } from "@/lib/comment-studio/template";
import type { StoredComment } from "@/lib/comment-studio/records";
import type { Plan } from "@/lib/comment-studio/plans";
import { applyRules, extractRules } from "@/lib/comment-studio/teacher-rules";

export type Audience = "parent" | "student";
export type ToneStyle = "practical" | "warm";

export type Settings = {
  purpose: string;
  advice: string;
  length: LengthPreset;
  /** 评语里加微信表情 [强] [加油] [握手] */
  emoji: boolean;
  /** 和每个学生最近几次收到的评语错开：0 = 不管，1/3/5 = 最近几次 */
  diffWindow: DiffWindow;
  /** 发给谁：家长 / 学生 */
  audience: Audience;
  /** 语气风格：务实交代 / 走心鼓励（试用） */
  tone: ToneStyle;
};

export type DiffWindow = 0 | 1 | 3 | 5;
export const DIFF_WINDOWS: DiffWindow[] = [0, 1, 3, 5];

export const DEFAULT_SETTINGS: Settings = {
  purpose: "阶段学习反馈",
  advice: "",
  length: "medium",
  emoji: true,
  diffWindow: 3,
  audience: "parent",
  tone: "practical",
};

export const PURPOSE_PRESETS = ["阶段学习反馈", "期中前提醒", "期末前提醒", "缺课补课提醒", "表扬鼓励"];

export const ADVICE_CHIPS = [
  "句子再短一点",
  "多肯定做得好的地方",
  "提醒按时完成出门测",
  "不要提排名",
  "多说具体怎么复习",
];

export const FEEDBACK_CHIPS = ["再短一点", "再具体一点", "语气更温和", "多鼓励一些", "少一点客套话", "开头换个说法"];

export type Candidate = {
  id: string;
  text: string;
  angle: string;
  source: "ai" | "library" | "edited";
  savedId?: string;
  /** AI 写这条时用的写法（开头、收尾……），复制时存进存档，下次避开 */
  plan?: Plan;
};

export type GroupState = {
  status: "queued" | "loading" | "ready" | "error";
  /** AI 写的和老师改过的候选（评语库里的另算） */
  candidates: Candidate[];
  /** 选中的候选 id（可以多选，学生之间轮换） */
  chosen: string[];
  /** 是不是程序自动选的（老师还没动过） */
  autoChosen: boolean;
  error?: string;
  feedback: string;
};

export type StudentState = {
  shift: number;
  edited?: string;
  copied?: boolean;
};

/** 评语库里属于这一类情况的评语，当作候选显示 */
export function libraryCandidates(library: StoredComment[], groupKey: string): Candidate[] {
  return library
    .filter((c) => c.signatureKey === groupKey)
    .map((c) => ({ id: `lib:${c.id}`, text: c.text, angle: c.title, source: "library", savedId: c.id }));
}

/** 某个学生这一类选中的评语模板（按选中顺序） */
/** 选用的评语；老师点名要加的句子（整体要求 + 这一类的意见）在这里补齐，评语库里的旧评语也一样 */
export function chosenTemplates(state: GroupState | undefined, library: StoredComment[], groupKey: string, advice = "") {
  if (!state) return [];
  const all = [...libraryCandidates(library, groupKey), ...state.candidates];
  const rules = extractRules(advice, state.feedback);
  return state.chosen
    .map((id) => all.find((c) => c.id === id)?.text)
    .filter((t): t is string => Boolean(t))
    .map((t) => applyRules(t, rules));
}
