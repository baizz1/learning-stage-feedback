import biology from "../../data/knowledge-library/biology.json";
import chemistry from "../../data/knowledge-library/chemistry.json";
import chinese from "../../data/knowledge-library/chinese.json";
import english from "../../data/knowledge-library/english.json";
import history from "../../data/knowledge-library/history.json";
import math from "../../data/knowledge-library/math.json";
import physics from "../../data/knowledge-library/physics.json";
import politics from "../../data/knowledge-library/politics.json";

/** 素材库条目（只列出评语用得到的字段）。 */
export type KnowledgeEntry = {
  id: string;
  knowledgePoint: string;
  keywords: string[][];
  commonMistakes: string[];
  studyAdvice: string[];
  /** 家长版：已改写成能直接放进评语的短句 */
  parentMistakes?: string[];
  parentAdvice?: string[];
};

export type LessonMaterial = {
  entryId: string;
  knowledgePoint: string;
  mistake: string | null;
  advice: string | null;
};

const LIBRARY: Record<string, KnowledgeEntry[]> = {
  语文: chinese.entries as KnowledgeEntry[],
  数学: math.entries as KnowledgeEntry[],
  英语: english.entries as KnowledgeEntry[],
  物理: physics.entries as KnowledgeEntry[],
  化学: chemistry.entries as KnowledgeEntry[],
  生物: biology.entries as KnowledgeEntry[],
  政治: politics.entries as KnowledgeEntry[],
  历史: history.entries as KnowledgeEntry[],
};

/** 与 scripts/check-knowledge-library.cjs 中的 normalize 保持一致 */
export function normalizeKnowledgeText(value: string) {
  return String(value)
    .trim()
    .replace(/^补\s*/, "")
    .replace(/\s+/g, "")
    .replace(/[【】（）()，、。；：:·\-—]/g, "")
    .toLowerCase();
}

/** 在学科内找最匹配的条目：某组关键词全部命中，命中字数最多者优先。 */
export function matchKnowledgeEntry(subject: string, lessonName: string) {
  const entries = LIBRARY[normalizeSubject(subject)] ?? [];
  const lesson = normalizeKnowledgeText(lessonName);
  let best: { entry: KnowledgeEntry; score: number } | null = null;
  for (const entry of entries) {
    for (const group of entry.keywords) {
      const words = group.map(normalizeKnowledgeText);
      if (!words.every((word) => lesson.includes(word))) continue;
      const score = words.reduce((sum, word) => sum + word.length, 0);
      if (!best || score > best.score) best = { entry, score };
    }
  }
  return best?.entry ?? null;
}

/**
 * 取某一讲的素材。seed 用来在多条错误/建议之间错开分配，
 * 同一讲都薄弱的两个同学拿到的建议不一样，同一个学生每次取到的一样。
 */
export function materialForLesson(
  subject: string,
  lessonName: string,
  seed: string,
): LessonMaterial | null {
  const entry = matchKnowledgeEntry(subject, lessonName);
  if (!entry) return null;
  const mistakes = usable(entry.parentMistakes) ?? entry.commonMistakes.filter(isParentFriendly);
  const advice = usable(entry.parentAdvice) ?? entry.studyAdvice.filter(isParentFriendly);
  const n = hashString(`${seed}|${entry.id}`);
  return {
    entryId: entry.id,
    knowledgePoint: cleanKnowledgePoint(entry.knowledgePoint),
    mistake: mistakes.length ? mistakes[n % mistakes.length] : null,
    advice: advice.length ? advice[(n >> 3) % advice.length] : null,
  };
}

function usable(list?: string[]) {
  return list && list.length ? list : null;
}

/** 没有家长版时的兜底：去掉括号说明，过滤带公式符号或太长的句子。 */
function isParentFriendly(sentence: string) {
  const text = stripParentheses(sentence);
  return [...text].length <= 36 && !/[{}|=<>≤≥²√∅∈∪∩⊆“”]/.test(text);
}

function stripParentheses(text: string) {
  return text.replace(/[（(][^）)]*[）)]/g, "").trim();
}

function cleanKnowledgePoint(point: string) {
  return stripParentheses(point).replace(/\s+/g, "");
}

function normalizeSubject(subject: string) {
  const s = subject.trim();
  if (s.includes("思想政治") || s === "道法") return "政治";
  return s;
}

export function hashString(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
