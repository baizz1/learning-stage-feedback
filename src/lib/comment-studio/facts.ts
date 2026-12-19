import type { LearningFeedbackRow } from "../learning-feedback/types";
import { friendlyName } from "../learning-feedback/analysis";
import { materialForLesson, type LessonMaterial } from "./knowledge";

/**
 * 把 Excel 行整理成每个学生的“事实”，并按情况分组。
 * 这里只陈述事实（看了几讲、出门测多少、全班同一讲平均多少），
 * 唯一带判断的是“建议薄弱科目”，老师可以在页面上改。
 */

// ---- 判断阈值（产品方维护，老师看不到） ----
/** 完课时长低于这个分钟数算“没看” */
const NOT_WATCHED_MINUTES = 10;
/** 完课时长低于全班同一讲中位数的这个比例算“没看完” */
const PARTIAL_RATIO = 0.6;
/** 没看的讲次达到这个比例算“基本没看” */
const MOSTLY_ABSENT_RATIO = 0.6;
/** 出门测交了不到这个比例算“出门测多数没交” */
const EXIT_MISSING_RATIO = 0.5;
/** 出门测平均比全班平均高/低这么多，算“高于/低于平均” */
const EXIT_GAP = 0.08;
/** 某科出门测比全班平均低这么多，建议为薄弱科目 */
const WEAK_SUBJECT_GAP = 0.1;
/** 某一讲比全班平均低这么多且低于 60%，也建议为薄弱科目 */
const WEAK_LESSON_GAP = 0.25;

export type LessonWatch = "full" | "partial" | "none";

export type LessonFact = {
  lessonNumber: number;
  lessonName: string;
  /** 去掉序号和【模块】标签后的课次名，例如“牛顿运动定律” */
  shortName: string;
  watch: LessonWatch;
  completedMinutes: number | null;
  exitConfigured: boolean;
  exitDone: boolean;
  exitRate: number | null;
  classAvg: number | null;
};

export type SubjectFact = {
  subject: string;
  lessons: LessonFact[];
  watchedCount: number;
  missed: LessonFact[];
  exitConfigured: number;
  exitDone: number;
  exitAvg: number | null;
  classAvg: number | null;
  gap: number | null;
  suggestedWeak: boolean;
  weakReason: string | null;
  /** 这一科比全班平均低得最多的那一讲 */
  worstLesson: LessonFact | null;
  material: LessonMaterial | null;
};

export type StudentFacts = {
  studentKey: string;
  studentName: string;
  shortName: string;
  lessonStart: number;
  lessonEnd: number;
  subjects: SubjectFact[];
  totalLessons: number;
  watchedLessons: number;
  missedLessons: number;
  exitConfigured: number;
  exitDone: number;
  exitAvg: number | null;
  classAvg: number | null;
  gap: number | null;
  rows: LearningFeedbackRow[];
};

export type WatchStatus = "all" | "some" | "none";
/** 学习效果：基本没看的学生不再细分（评语重点都是先把课看起来） */
export type PerfStatus = "strong" | "steady" | "weak1" | "weak2" | "noexit";

export type Signature = { watch: WatchStatus; perf: PerfStatus | null };

export const WATCH_LABELS: Record<WatchStatus, string> = {
  all: "全部看完",
  some: "有缺课",
  none: "基本没看",
};
export const PERF_LABELS: Record<PerfStatus, string> = {
  strong: "出门测高于平均",
  steady: "表现平稳",
  weak1: "1 科薄弱",
  weak2: "2 科及以上薄弱",
  noexit: "出门测多数没交",
};

export function signatureKey(sig: Signature) {
  return `${sig.watch}|${sig.perf ?? "-"}`;
}

export function parseSignatureKey(key: string): Signature | null {
  const [watch, perf] = key.split("|");
  if (!(watch in WATCH_LABELS)) return null;
  if (watch === "none") return perf === "-" ? { watch: "none", perf: null } : null;
  if (!(perf in PERF_LABELS)) return null;
  return { watch: watch as WatchStatus, perf: perf as PerfStatus };
}

export function signatureLabel(sig: Signature) {
  return sig.perf ? `${WATCH_LABELS[sig.watch]} · ${PERF_LABELS[sig.perf]}` : WATCH_LABELS[sig.watch];
}

/** 给 AI 和老师看的一句话说明 */
export function signatureDescription(sig: Signature) {
  const watch = {
    all: "这一阶段的课全部看完了",
    some: "这一阶段有几讲课没看",
    none: "这一阶段大部分课都没看",
  }[sig.watch];
  const perf = sig.perf
    ? {
        strong: "出门测整体高于全班平均，没有薄弱科目",
        steady: "出门测和全班平均差不多，没有明显的薄弱科目",
        weak1: "有 1 个科目出门测明显低于全班平均，需要重点提醒",
        weak2: "有 2 个及以上科目出门测明显低于全班平均，需要重点提醒",
        noexit: "出门测大部分没有提交，无法判断掌握情况",
      }[sig.perf]
    : "";
  return perf ? `${watch}；${perf}` : watch;
}

export function shortLessonName(lessonName: string) {
  return lessonName
    .replace(/^补\s*/, "")
    .replace(/^\s*\d+\s*/, "")
    .replace(/^\s*第\s*[\d一二三四五六七八九十]+\s*[讲课次]\s*/, "")
    .replace(/【[^】]*】/g, "")
    .replace(/[（(]\s*[一二三四五六七八九十\d]+\s*[）)]\s*$/, "")
    .trim();
}

function lessonKey(row: Pick<LearningFeedbackRow, "subject" | "lessonName">) {
  return `${row.subject}#${row.lessonName.replace(/^补\s*/, "").trim()}`;
}

function average(values: number[]) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 全班（整张表）每一讲的参照值：出门测平均、完课时长中位数 */
export function computeClassStats(rows: LearningFeedbackRow[]) {
  const buckets = new Map<string, { exits: number[]; minutes: number[] }>();
  for (const row of rows) {
    const key = lessonKey(row);
    const bucket = buckets.get(key) ?? { exits: [], minutes: [] };
    if (row.exitCompleted && row.exitAccuracy !== null) bucket.exits.push(row.exitAccuracy);
    if ((row.completedMinutes ?? 0) >= NOT_WATCHED_MINUTES) bucket.minutes.push(row.completedMinutes!);
    buckets.set(key, bucket);
  }
  const stats = new Map<string, { exitAvg: number | null; minutesMedian: number | null }>();
  for (const [key, bucket] of buckets) {
    stats.set(key, { exitAvg: average(bucket.exits), minutesMedian: median(bucket.minutes) });
  }
  return stats;
}

export type ClassStats = ReturnType<typeof computeClassStats>;

export function buildStudentFacts(
  studentRows: LearningFeedbackRow[],
  classStats: ClassStats,
): StudentFacts {
  const rows = [...studentRows].sort((a, b) => a.lessonNumber - b.lessonNumber || a.sourceRow - b.sourceRow);
  const first = rows[0];
  const bySubject = new Map<string, LessonFact[]>();

  for (const row of rows) {
    const stat = classStats.get(lessonKey(row));
    const minutes = row.completedMinutes;
    const reference = stat?.minutesMedian ?? 120;
    const watch: LessonWatch =
      minutes === null || minutes < NOT_WATCHED_MINUTES
        ? "none"
        : minutes < reference * PARTIAL_RATIO
          ? "partial"
          : "full";
    const fact: LessonFact = {
      lessonNumber: row.lessonNumber,
      lessonName: row.lessonName,
      shortName: shortLessonName(row.lessonName) || row.lessonName,
      watch,
      completedMinutes: minutes,
      exitConfigured: row.exitConfigured,
      exitDone: row.exitCompleted && row.exitAccuracy !== null,
      exitRate: row.exitCompleted ? row.exitAccuracy : null,
      classAvg: stat?.exitAvg ?? null,
    };
    const subject = row.subject || "未分科";
    bySubject.set(subject, [...(bySubject.get(subject) ?? []), fact]);
  }

  const subjects: SubjectFact[] = [...bySubject].map(([subject, lessons]) => {
    const done = lessons.filter((l) => l.exitDone && l.exitRate !== null && l.classAvg !== null);
    const exitAvg = average(done.map((l) => l.exitRate!));
    const classAvg = average(done.map((l) => l.classAvg!));
    const gap = exitAvg !== null && classAvg !== null ? exitAvg - classAvg : null;
    const worst = [...done].sort((a, b) => a.exitRate! - a.classAvg! - (b.exitRate! - b.classAvg!))[0] ?? null;
    const worstGap = worst ? worst.exitRate! - worst.classAvg! : null;

    let weakReason: string | null = null;
    if (gap !== null && gap <= -WEAK_SUBJECT_GAP) {
      weakReason = `出门测平均 ${pct(exitAvg)}，全班 ${pct(classAvg)}`;
    } else if (worst && worstGap !== null && worstGap <= -WEAK_LESSON_GAP && worst.exitRate! < 0.6) {
      weakReason = `第${worst.lessonNumber}讲出门测 ${pct(worst.exitRate)}，全班 ${pct(worst.classAvg)}`;
    }

    return {
      subject,
      lessons,
      watchedCount: lessons.filter((l) => l.watch !== "none").length,
      missed: lessons.filter((l) => l.watch === "none"),
      exitConfigured: lessons.filter((l) => l.exitConfigured).length,
      exitDone: lessons.filter((l) => l.exitDone).length,
      exitAvg,
      classAvg,
      gap,
      suggestedWeak: weakReason !== null,
      weakReason,
      worstLesson: worst,
      material: worst ? materialForLesson(subject, worst.lessonName, first.studentKey) : null,
    };
  });

  const allLessons = subjects.flatMap((s) => s.lessons);
  const done = allLessons.filter((l) => l.exitDone && l.exitRate !== null && l.classAvg !== null);
  const exitAvg = average(done.map((l) => l.exitRate!));
  const classAvg = average(done.map((l) => l.classAvg!));

  return {
    studentKey: first.studentKey,
    studentName: first.studentName,
    shortName: friendlyName(first.studentName),
    lessonStart: Math.min(...rows.map((r) => r.lessonNumber)),
    lessonEnd: Math.max(...rows.map((r) => r.lessonNumber)),
    subjects,
    totalLessons: allLessons.length,
    watchedLessons: allLessons.filter((l) => l.watch !== "none").length,
    missedLessons: allLessons.filter((l) => l.watch === "none").length,
    exitConfigured: allLessons.filter((l) => l.exitConfigured).length,
    exitDone: allLessons.filter((l) => l.exitDone).length,
    exitAvg,
    classAvg,
    gap: exitAvg !== null && classAvg !== null ? exitAvg - classAvg : null,
    rows,
  };
}

export function buildAllStudentFacts(rows: LearningFeedbackRow[]) {
  const stats = computeClassStats(rows);
  const byStudent = new Map<string, LearningFeedbackRow[]>();
  for (const row of rows) byStudent.set(row.studentKey, [...(byStudent.get(row.studentKey) ?? []), row]);
  return [...byStudent.values()].map((studentRows) => buildStudentFacts(studentRows, stats));
}

/** 能被标为薄弱的科目：必须有出门测成绩，评语里才有数据可说 */
export function weakCandidates(facts: StudentFacts) {
  return facts.subjects.filter((s) => s.worstLesson !== null);
}

/** 实际的薄弱科目：老师改过就以老师为准，否则用程序建议。按差距从大到小排。 */
export function effectiveWeakSubjects(facts: StudentFacts, override?: string[]) {
  const candidates = weakCandidates(facts);
  const chosen = override
    ? candidates.filter((s) => override.includes(s.subject))
    : candidates.filter((s) => s.suggestedWeak);
  return chosen.sort((a, b) => (a.gap ?? 0) - (b.gap ?? 0));
}

export function computeSignature(facts: StudentFacts, weakSubjects: SubjectFact[]): Signature {
  const watch: WatchStatus =
    facts.missedLessons === 0
      ? "all"
      : facts.missedLessons >= Math.ceil(facts.totalLessons * MOSTLY_ABSENT_RATIO)
        ? "none"
        : "some";
  if (watch === "none") return { watch, perf: null };

  if (weakSubjects.length >= 2) return { watch, perf: "weak2" };
  if (weakSubjects.length === 1) return { watch, perf: "weak1" };
  const exitMostlyMissing =
    facts.exitDone === 0 ||
    (facts.exitConfigured > 0 && facts.exitDone / facts.exitConfigured < EXIT_MISSING_RATIO);
  if (exitMostlyMissing || facts.gap === null) return { watch, perf: "noexit" };
  return { watch, perf: facts.gap >= EXIT_GAP ? "strong" : "steady" };
}

export function pct(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${Math.round(Math.max(0, value) * 100)}%`;
}
