/**
 * 老师的“硬性要求”：从老师写的意见、整体要求里认出来的、可以用程序检查的要求，
 * 比如“在第一句之前统一加上‘经过这么长时间的学习’”。
 *
 * - AI 生成时写进提示词，没做到就让它返工
 * - 返工后还没做到，程序直接补上（开头的插在“家长您好，”后面，结尾的接在最后）
 * - 评语库里的旧评语、之前选好的评语，显示和复制时也会按这些要求补上
 * 这样老师提的要求一定会出现在发给家长的评语里。
 */

export type RulePosition = "start" | "end" | "contain" | "forbid";
export type TeacherRule = { position: RulePosition; phrase: string };

const QUOTE_RE = /[“"「『‘']([^”"」』’'\n]{1,40})[”"」』’']/g;
const START_RE = /开头|开篇|第一句|首句|句首|最前|最开始|问候(语)?(之|以)?后|您好(之|以)?后/;
const END_RE = /结尾|末尾|收尾|最后|句末|结束|落款|署名/;
const FORBID_RE = /不要|别再?|不能|禁止|去掉|删掉|删除|不用|不许|避免|少用|换掉/;
const ADD_RE = /加上?|加入|写上?|带上|用|改成|换成|统一|都|必须|一律|要有|包含|出现/;

/** 不带引号的写法：“开头加上经过这么长时间的学习” */
const BARE_START_RE = /(?:开头|开篇|第一句(?:之|以)?前|首句|句首|最前面?)(?:统一|都|一律)?(?:加上?|写上?|加入|带上)[：:，,\s]*([^；;。！!\n，,“”"「」]{2,30})/g;
const BARE_END_RE = /(?:结尾|末尾|最后一句(?:之|以)?后|最后|句末)(?:统一|都|一律)?(?:加上?|写上?|加入|带上)[：:，,\s]*([^；;。！!\n，,“”"「」]{2,30})/g;

const clean = (phrase: string) => phrase.trim().replace(/^[，,。.！!？?；;：:、\s]+|[，,。.！!？?；;：:、\s]+$/g, "");

/** 比较时只看字，不看标点、空白和表情代码 */
export function normalizeRuleText(text: string) {
  return text
    .replace(/\[(强|加油|握手)\]/g, "")
    .replace(/[\s，,。.！!？?；;：:、“”"'‘’（）()【】\[\]…—~～-]/g, "");
}

export function extractRules(...sources: (string | undefined)[]): TeacherRule[] {
  const rules: TeacherRule[] = [];
  const add = (position: RulePosition, raw: string) => {
    const phrase = clean(raw);
    if (!phrase || normalizeRuleText(phrase).length < 2) return;
    if (rules.some((r) => normalizeRuleText(r.phrase) === normalizeRuleText(phrase))) return;
    rules.push({ position, phrase });
  };
  for (const source of sources) {
    if (!source?.trim()) continue;
    // 按句拆开，每句单独判断（“开头加上……；结尾不要……”）
    for (const sentence of source.split(/[；;\n。]/)) {
      if (!sentence.trim()) continue;
      let quoted = false;
      for (const m of sentence.matchAll(QUOTE_RE)) {
        quoted = true;
        const before = sentence.slice(0, m.index);
        const after = sentence.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 8);
        const context = before.slice(-16) + after;
        if (FORBID_RE.test(before.slice(-8))) add("forbid", m[1]);
        else if (START_RE.test(context)) add("start", m[1]);
        else if (END_RE.test(context)) add("end", m[1]);
        else if (ADD_RE.test(context)) add("contain", m[1]);
      }
      if (quoted) continue;
      for (const m of sentence.matchAll(BARE_START_RE)) add("start", m[1]);
      for (const m of sentence.matchAll(BARE_END_RE)) add("end", m[1]);
    }
  }
  return rules;
}

const GREETING_RE = /^(\s*(?:\{\{\s*name\s*\}\}|[^，,。！!\s]{0,8})?家长[您你]?好[呀啊]?(?:\[(?:强|加油|握手)\])*[，,！!。：:\s]*)/;

function splitGreeting(text: string) {
  const m = text.match(GREETING_RE);
  return m ? { greeting: m[1], body: text.slice(m[1].length) } : { greeting: "", body: text };
}

export function ruleSatisfied(text: string, rule: TeacherRule) {
  const phrase = normalizeRuleText(rule.phrase);
  if (rule.position === "forbid") return !normalizeRuleText(text).includes(phrase);
  if (rule.position === "contain") return normalizeRuleText(text).includes(phrase);
  if (rule.position === "start") return normalizeRuleText(splitGreeting(text).body).startsWith(phrase);
  return normalizeRuleText(text).endsWith(phrase);
}

export function ruleText(rule: TeacherRule) {
  return {
    start: `开头（“家长您好，”之后的第一句）必须是“${rule.phrase}”`,
    end: `最后一句必须是“${rule.phrase}”`,
    contain: `评语里必须有“${rule.phrase}”`,
    forbid: `评语里不能出现“${rule.phrase}”`,
  }[rule.position];
}

export function ruleIssues(text: string, rules: TeacherRule[]) {
  return rules.filter((r) => !ruleSatisfied(text, r)).map((r) => `没做到老师的要求：${ruleText(r)}`);
}

const endsWithStop = (s: string) => /[，,。.！!？?；;]$|\[(强|加油|握手)\]$/.test(s);

/** 程序兜底：把没做到的“加上”类要求直接补进评语（“不能出现”的只能交给 AI 改） */
export function applyRules(text: string, rules: TeacherRule[]) {
  let out = text;
  for (const rule of rules) {
    if (rule.position === "forbid" || ruleSatisfied(out, rule)) continue;
    if (rule.position === "start") {
      const { greeting, body } = splitGreeting(out);
      const phrase = rule.phrase.trim();
      out = `${greeting}${phrase}${endsWithStop(phrase) ? "" : "，"}${body.trimStart()}`;
    } else {
      const base = out.trimEnd();
      const phrase = rule.phrase.trim();
      const sep = endsWithStop(base) ? "" : "。";
      out = `${base}${sep}${phrase}${endsWithStop(phrase) ? "" : rule.position === "end" ? "。" : "。"}`;
    }
  }
  return out;
}

/** 比较“和上次像不像”时去掉老师统一要求的句子：这些每次都一样是老师要的，不算重复 */
export function stripRulePhrases(text: string, rules: TeacherRule[]) {
  let out = text;
  for (const rule of rules) {
    if (rule.position === "forbid") continue;
    out = out.split(rule.phrase.trim()).join("");
  }
  return out;
}
