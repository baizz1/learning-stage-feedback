import { INTRO_RE, WECHAT_EMOJI_RE } from "./style";

/**
 * 和以前发过的评语比，看是不是“换汤不换药”。
 * 去掉空位、表情、数字和标点后，按相邻两个字的重合度比较；另外单独看开头和结尾。
 */

const GREETING_RE = /^(\{\{name\}\}|某某)?(的)?(家长|妈妈|爸爸)?(您好|你好)?/;

/**
 * 去掉“您好”后面交代反馈内容的那一句（“这是某某这阶段的学习反馈”），
 * 这句每次都差不多是应该的，不算重复。
 */
export function stripIntro(text: string) {
  const t = text.trim();
  const greet = t.match(GREETING_RE)?.[0] ?? "";
  const rest = t.slice(greet.length).replace(/^[，,！!。\s]+/, "");
  const first = rest.match(/^[^，,。！!？?；;\n]{0,40}[，,。！!？?；;]/)?.[0] ?? "";
  if (!first || !INTRO_RE.test(first.replace(/\{\{[^}]+\}\}/g, ""))) return t;
  return `${greet}，${rest.slice(first.length)}`;
}

export function normalizeForCompare(text: string) {
  return text
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/\[\[|\]\]/g, "")
    .replace(WECHAT_EMOJI_RE, "")
    .replace(/\[[^\]\s]{1,4}\]/g, "")
    .replace(/[0-9０-９%％]+/g, "")
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

function body(text: string) {
  const trimmed = text.trim().replace(GREETING_RE, "").replace(/^[，,！!。\s]+/, "");
  return normalizeForCompare(trimmed);
}

function bigrams(text: string) {
  const chars = [...text];
  const set = new Set<string>();
  for (let i = 0; i < chars.length - 1; i += 1) set.add(chars[i] + chars[i + 1]);
  return set;
}

export function similarity(a: string, b: string) {
  const x = bigrams(body(a));
  const y = bigrams(body(b));
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const g of x) if (y.has(g)) both += 1;
  return both / (x.size + y.size - both);
}

const OPEN_LEN = 6;
const END_LEN = 6;
export const TOO_SIMILAR = 0.45;

/** 按标点和表情切成小句，每句去掉空位、标点后比较 */
function clauses(text: string) {
  const trimmed = text.trim().replace(GREETING_RE, "");
  return trimmed
    .replace(WECHAT_EMOJI_RE, "。")
    .split(/[，,。！!？?；;\n]+/)
    .map(normalizeForCompare)
    .filter((c) => [...c].length >= 4);
}

const sameStart = (a: string, b: string, n: number) => [...a].length >= n && [...a].slice(0, n).join("") === [...b].slice(0, n).join("");
const sameEnd = (a: string, b: string, n: number) => [...a].length >= n && [...a].slice(-n).join("") === [...b].slice(-n).join("");

/** 返回给 AI 返工用的问题；没问题返回空数组 */
export function repetitionIssues(rawText: string, rawRecent: string[]) {
  if (!rawRecent.length) return [];
  const text = stripIntro(rawText);
  const recent = rawRecent.map(stripIntro);
  const issues = new Set<string>();
  const mine = body(text);
  const myClauses = clauses(text);
  for (const old of recent) {
    const theirs = body(old);
    const oldClauses = clauses(old);
    if (similarity(text, old) >= TOO_SIMILAR) issues.add("和这些家长最近收到的评语太像了，换一个切入点和句式重写");
    if (sameStart(mine, theirs, OPEN_LEN) || (myClauses[0] && myClauses[0] === oldClauses[0])) {
      issues.add("交代完反馈内容后的第一句和最近发过的一样，换个开头");
    }
    const myLast = myClauses[myClauses.length - 1];
    if (sameEnd(mine, theirs, END_LEN) || (myLast && myLast === oldClauses[oldClauses.length - 1])) {
      issues.add("最后一句和最近发过的一样，换个说法收尾");
    }
  }
  return [...issues];
}

/** 和最近发过的哪一条都不算太像 */
export function isFresh(text: string, recent: string[]) {
  const mine = stripIntro(text);
  return recent.every((old) => similarity(mine, stripIntro(old)) < TOO_SIMILAR);
}

/**
 * 和最近发过的评语共用的句子片段（连续 min 个字以上，不跨空位和标点）。
 * “家长您好”不算。返回最长的那些片段。
 */
export function sharedPhrases(text: string, recent: string[], min = 7) {
  const cut = (t: string) =>
    t
      .replace(/\{\{[^}]+\}\}/g, "|")
      .replace(/\[\[|\]\]/g, "")
      .replace(WECHAT_EMOJI_RE, "|")
      .replace(/\[[^\]\s]{1,4}\]/g, "|")
      .replace(/家长您好/g, "|")
      .replace(/[0-9０-９%％]+/g, "|")
      .split(/[\s\p{P}\p{S}|]+/u)
      .filter((c) => [...c].length >= min);
  const found = new Set<string>();
  const olds = recent.map(stripIntro).flatMap(cut);
  for (const clause of cut(stripIntro(text))) {
    const chars = [...clause];
    let best = "";
    for (let i = 0; i < chars.length; i += 1) {
      for (let len = Math.max(min, [...best].length + 1); i + len <= chars.length; len += 1) {
        const piece = chars.slice(i, i + len).join("");
        if (olds.some((o) => o.includes(piece))) best = piece;
        else break;
      }
    }
    if (best) found.add(best);
  }
  return [...found];
}

export function phraseIssues(text: string, recent: string[]) {
  return sharedPhrases(text, recent).map((p) => `“${p}”这个说法这些家长最近收到过，换个说法`);
}
