import { pct, type Signature, type StudentFacts, type SubjectFact } from "./facts";

/**
 * 评语里的“空位”。AI 写评语时把会变的地方写成 {{key}}，
 * 代码再给每个学生填入各自的数据。
 */
export type SlotDef = {
  key: string;
  /** 老师编辑评语时看到的中文名，例如 {名字} */
  label: string;
  /** 告诉 AI 这个空位填的是什么 */
  meaning: string;
  /** 这个空位在什么情况下一定有值 */
  available: (sig: Signature) => boolean;
};

const always = () => true;
const hasMissed = (sig: Signature) => sig.watch !== "all";
const hasExit = (sig: Signature) => sig.perf !== null && sig.perf !== "noexit";
const weak1 = (sig: Signature) => sig.perf === "weak1" || sig.perf === "weak2";
const weak2 = (sig: Signature) => sig.perf === "weak2";

function weakSlots(n: 1 | 2): SlotDef[] {
  const available = n === 1 ? weak1 : weak2;
  const which = n === 1 ? "最需要关注的薄弱科目" : "第二个薄弱科目";
  return [
    { key: `weak${n}.subject`, label: `薄弱科目${n}`, meaning: `${which}，如“物理”`, available },
    { key: `weak${n}.lesson`, label: `薄弱讲次${n}`, meaning: `该科最需要补的一讲，如“第5讲”`, available },
    { key: `weak${n}.lessonName`, label: `薄弱课名${n}`, meaning: "该讲课名，如“牛顿运动定律”", available },
    { key: `weak${n}.exit`, label: `薄弱讲出门测${n}`, meaning: "该讲出门测正确率，如“40%”", available },
    { key: `weak${n}.classAvg`, label: `薄弱讲全班平均${n}`, meaning: "全班该讲出门测平均，如“72%”", available },
    { key: `weak${n}.point`, label: `知识点${n}`, meaning: "该讲对应的知识点", available },
    { key: `weak${n}.mistake`, label: `常见问题${n}`, meaning: "该知识点同学们常见的问题，名词短语，能接在“常见的问题是”后面", available },
    { key: `weak${n}.advice`, label: `学习建议${n}`, meaning: "一条具体做法，动宾短语，能接在“建议孩子”后面", available },
  ];
}

export const SLOT_DEFS: SlotDef[] = [
  { key: "name", label: "名字", meaning: "学生的称呼，如“知远”（不含姓）", available: always },
  { key: "lessonRange", label: "讲次范围", meaning: "本阶段讲次，如“第1—10讲”", available: always },
  { key: "subjectList", label: "所学科目", meaning: "学生所学科目，如“数学和物理”", available: always },
  { key: "totalLessons", label: "总讲数", meaning: "本阶段各科合计讲数，如“20”", available: always },
  { key: "watchedLessons", label: "已看讲数", meaning: "已经看过的讲数（不是没看讲数），如“18”", available: (sig) => sig.watch !== "none" },
  { key: "missedCount", label: "没看讲数", meaning: "没看的讲数，如“2”", available: hasMissed },
  { key: "missedLessons", label: "没看的讲次", meaning: "没看的具体讲次，如“数学第3讲、物理第5讲”", available: hasMissed },
  { key: "exitAvg", label: "出门测平均", meaning: "学生出门测平均正确率，如“86%”", available: hasExit },
  { key: "classExitAvg", label: "全班出门测平均", meaning: "全班同样讲次的出门测平均，如“80%”", available: hasExit },
  { key: "exitMissingSubjects", label: "没交出门测科目", meaning: "还有出门测没完成的具体科目，如“数学”或“数学和物理”", available: always },
  {
    key: "reviewLessons",
    label: "需要回看的讲次",
    meaning: "已交但正确率低于70%的讲次，按正确率从低到高，最多3个，如“数学第3讲《不等式综合》、物理第2讲《运动学基础》”",
    available: always,
  },
  ...weakSlots(1),
  ...weakSlots(2),
];

/** 不保证有值的空位（素材可能匹配不到、出门测可能都交了），必须放在 [[ ]] 里 */
/** 兼容历史评语库里已存的旧空位（新生成不再使用） */
const LEGACY_SLOT_DEFS: SlotDef[] = [
  { key: "exitMissingCount", label: "没交出门测次数", meaning: "没交的出门测次数，如“3”", available: always },
];

export const OPTIONAL_SLOT_KEYS = new Set([
  "exitMissingSubjects",
  "exitMissingCount",
  "reviewLessons",
  ...SLOT_DEFS.filter((s) => /\.(point|mistake|advice)$/.test(s.key)).map((s) => s.key),
]);

const ALL_SLOT_DEFS = [...SLOT_DEFS, ...LEGACY_SLOT_DEFS];
const SLOT_BY_KEY = new Map(ALL_SLOT_DEFS.map((s) => [s.key, s]));
const SLOT_BY_LABEL = new Map(ALL_SLOT_DEFS.map((s) => [s.label, s]));

export function slotDef(key: string) {
  return SLOT_BY_KEY.get(key);
}

export function allowedSlots(sig: Signature) {
  return SLOT_DEFS.filter((s) => s.available(sig));
}

export type SlotValues = Record<string, string | null>;

function joinChinese(list: string[]) {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join("、")}和${list[list.length - 1]}`;
}

function weakValues(n: 1 | 2, subject: SubjectFact | undefined): SlotValues {
  const lesson = subject?.worstLesson;
  return {
    [`weak${n}.subject`]: subject?.subject ?? null,
    [`weak${n}.lesson`]: lesson ? `第${lesson.lessonNumber}讲` : null,
    [`weak${n}.lessonName`]: lesson?.shortName ?? null,
    [`weak${n}.exit`]: lesson ? pct(lesson.exitRate) : null,
    [`weak${n}.classAvg`]: lesson ? pct(lesson.classAvg) : null,
    [`weak${n}.point`]: subject?.material?.knowledgePoint ?? null,
    [`weak${n}.mistake`]: subject?.material?.mistake ?? null,
    [`weak${n}.advice`]: subject?.material?.advice ?? null,
  };
}

/** 没看的讲次按科目合并：“数学第1、2、3讲，物理第5讲”；太多时只列前 6 讲，后面写“等N讲” */
export function formatMissed(facts: StudentFacts) {
  const multi = facts.subjects.length > 1;
  const total = facts.subjects.reduce((n, s) => n + s.missed.length, 0);
  let budget = 6;
  const parts: string[] = [];
  for (const s of facts.subjects) {
    if (!s.missed.length || budget <= 0) continue;
    const nums = s.missed.slice(0, budget).map((l) => l.lessonNumber);
    budget -= nums.length;
    parts.push(`${multi ? s.subject : ""}第${nums.join("、")}讲`);
  }
  const shown = 6 - Math.max(budget, 0);
  return parts.join("，") + (total > shown ? `等${total}讲` : "");
}

/** 已交但正确率低于 70% 的讲次，从低到高，最多 3 个 */
export const REVIEW_THRESHOLD = 0.7;
export function reviewLessonsText(facts: StudentFacts) {
  const multi = facts.subjects.length > 1;
  const list = facts.subjects
    .flatMap((s) =>
      s.lessons
        .filter((l) => l.exitDone && l.exitRate !== null && l.exitRate < REVIEW_THRESHOLD)
        .map((l) => ({ rate: l.exitRate!, text: `${multi ? s.subject : ""}第${l.lessonNumber}讲《${l.shortName}》` })),
    )
    .sort((a, b) => a.rate - b.rate)
    .slice(0, 3);
  return list.length ? list.map((l) => l.text).join("、") : null;
}

/** 还有出门测没完成的具体科目，如“数学”或“数学和物理” */
export function missingExitSubjectsText(facts: StudentFacts) {
  const subjects = facts.subjects
    .filter((s) => s.exitConfigured > s.exitDone)
    .map((s) => s.subject);
  return subjects.length ? joinChinese(subjects) : null;
}

export function buildSlotValues(facts: StudentFacts, weakSubjects: SubjectFact[]): SlotValues {
  const missedText = formatMissed(facts);
  return {
    name: facts.shortName,
    lessonRange:
      facts.lessonStart === facts.lessonEnd
        ? `第${facts.lessonStart}讲`
        : `第${facts.lessonStart}—${facts.lessonEnd}讲`,
    subjectList: joinChinese(facts.subjects.map((s) => s.subject)),
    totalLessons: String(facts.totalLessons),
    watchedLessons: String(facts.watchedLessons),
    missedCount: facts.missedLessons ? String(facts.missedLessons) : null,
    missedLessons: missedText || null,
    exitAvg: facts.exitAvg !== null ? pct(facts.exitAvg) : null,
    classExitAvg: facts.classAvg !== null ? pct(facts.classAvg) : null,
    reviewLessons: reviewLessonsText(facts),
    exitMissingSubjects: missingExitSubjectsText(facts),
    exitMissingCount:
      facts.exitConfigured - facts.exitDone > 0 ? String(facts.exitConfigured - facts.exitDone) : null,
    ...weakValues(1, weakSubjects[0]),
    ...weakValues(2, weakSubjects[1]),
  };
}

/** 存储格式 {{weak1.subject}} → 老师编辑时看到的 {薄弱科目1} */
export function toEditableText(template: string) {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (all, key: string) => {
    const def = SLOT_BY_KEY.get(key);
    return def ? `{${def.label}}` : all;
  });
}

/** 老师编辑后的 {薄弱科目1} → 存储格式 {{weak1.subject}}；认不出的中文名原样保留，交给校验报错 */
export function fromEditableText(text: string) {
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}|\{([^{}\s]{1,12})\}/g, (all, key: string | undefined, label: string | undefined) => {
    if (key) return `{{${key}}}`;
    const def = label ? SLOT_BY_LABEL.get(label) : undefined;
    return def ? `{{${def.key}}}` : all;
  });
}
