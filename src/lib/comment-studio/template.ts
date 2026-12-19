import { allowedSlots, OPTIONAL_SLOT_KEYS, slotDef, type SlotValues } from "./slots";
import type { Signature } from "./facts";
import { protectEmoji, restoreEmoji } from "./style";

/**
 * 评语模板 = 带空位的文字：
 *   {{key}}   空位，按学生填入数据
 *   [[ ... ]] 可省略的片段：里面有空位没有值时，整段去掉（用于素材句）
 *   [强]      微信表情代码，原样输出（解析时先保护起来，避免和 [[ ]] 混淆）
 */

export type LengthPreset = "short" | "medium" | "long";

export const LENGTH_PRESETS: Record<LengthPreset, { label: string; min: number; max: number }> = {
  short: { label: "简短", min: 50, max: 110 },
  medium: { label: "适中", min: 90, max: 170 },
  long: { label: "详细", min: 150, max: 260 },
};

const SLOT_RE = /\{\{\s*([\w.]+)\s*\}\}/g;
const SUBJECT_NAMES = ["语文", "数学", "英语", "物理", "化学", "生物", "政治", "历史", "地理"];

export type RenderPart = { text: string; slot?: string };

export type RenderResult = {
  ok: boolean;
  text: string;
  /** 分段结果，页面上用来把填进去的数据高亮显示 */
  parts: RenderPart[];
  missing: string[];
};

export function templateSlots(template: string) {
  return [...new Set([...template.matchAll(SLOT_RE)].map((m) => m[1]))];
}

/** 把模板拆成：普通文字 / 可省略片段 */
export function splitOptional(template: string) {
  const pieces: { text: string; optional: boolean }[] = [];
  let rest = protectEmoji(template);
  while (rest.length) {
    const start = rest.indexOf("[[");
    if (start < 0) {
      pieces.push({ text: rest, optional: false });
      break;
    }
    const end = rest.indexOf("]]", start + 2);
    if (end < 0) {
      pieces.push({ text: rest, optional: false });
      break;
    }
    if (start > 0) pieces.push({ text: rest.slice(0, start), optional: false });
    pieces.push({ text: rest.slice(start + 2, end), optional: true });
    rest = rest.slice(end + 2);
  }
  return pieces.map((p) => ({ ...p, text: restoreEmoji(p.text) }));
}

function fillPiece(text: string, values: SlotValues) {
  const parts: RenderPart[] = [];
  const missing: string[] = [];
  let last = 0;
  for (const m of text.matchAll(SLOT_RE)) {
    if (m.index! > last) parts.push({ text: text.slice(last, m.index) });
    const value = values[m[1]];
    if (value === null || value === undefined || value === "") missing.push(m[1]);
    else parts.push({ text: value, slot: m[1] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return { parts, missing };
}

export function renderTemplate(template: string, values: SlotValues): RenderResult {
  const parts: RenderPart[] = [];
  const missing: string[] = [];
  for (const piece of splitOptional(template)) {
    const filled = fillPiece(piece.text, values);
    if (piece.optional && filled.missing.length) continue;
    parts.push(...filled.parts);
    missing.push(...filled.missing);
  }
  cleanSpaces(parts);
  const text = tidy(parts.map((p) => p.text).join(""));
  return { ok: missing.length === 0, text, parts, missing: [...new Set(missing)] };
}

const LATIN = /[A-Za-z]/;

/**
 * 中文评语里不该有空格：AI 偶尔会在句号后、数字两边加空格，省略片段后也会留下空格。
 * 只保留两个英文字母之间的空格（比如英文单词）。
 */
function cleanSpaces(parts: RenderPart[]) {
  parts.forEach((part, i) => {
    if (part.slot) return;
    const prev = parts[i - 1]?.text.slice(-1) ?? "";
    const next = parts[i + 1]?.text.charAt(0) ?? "";
    const full = prev + part.text + next;
    let out = "";
    for (let k = prev.length; k < full.length - next.length; k += 1) {
      const ch = full[k];
      if (ch !== " " && ch !== "\t") {
        out += ch;
        continue;
      }
      let l = k - 1;
      while (l >= 0 && (full[l] === " " || full[l] === "\t")) l -= 1;
      let r = k + 1;
      while (r < full.length && (full[r] === " " || full[r] === "\t")) r += 1;
      if (l >= 0 && r < full.length && LATIN.test(full[l]) && LATIN.test(full[r]) && full[k - 1] !== " ") out += " ";
    }
    part.text = out;
  });
}

/** 去掉省略片段后可能留下的多余标点和空白 */
function tidy(text: string) {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/([，。！？；])\s*[，。；]+/g, "$1")
    .replace(/^\s+|\s+$/g, "");
}

export type ValidationContext = {
  signature: Signature;
  /** 用来试填的学生数据（名字可以是占位） */
  members: SlotValues[];
  length: LengthPreset;
  /** 不允许写死在模板里的词：课次名、知识点等 */
  forbiddenTerms?: string[];
  /** 老师自己写的整体要求/修改意见：里面明确提到的数字、科目、讲次允许保留 */
  allowedFromTeacher?: string;
};

export function validateTemplate(template: string, ctx: ValidationContext) {
  const issues: string[] = [];
  const allowed = new Set(allowedSlots(ctx.signature).map((s) => s.key));
  const used = templateSlots(template);

  if (!used.includes("name")) issues.push("缺少 {{name}}，评语里要称呼学生");
  for (const key of used) {
    if (!slotDef(key)) issues.push(`不存在的空位 {{${key}}}`);
    else if (!allowed.has(key)) issues.push(`这一类学生没有 {{${key}}} 的数据，不能使用`);
  }
  const bracketed = protectEmoji(template);
  if ((bracketed.match(/\[\[/g) ?? []).length !== (bracketed.match(/\]\]/g) ?? []).length) {
    issues.push("[[ 和 ]] 没有成对出现");
  }
  for (const piece of splitOptional(template)) {
    if (piece.optional) continue;
    const bare = templateSlots(piece.text).filter((k) => OPTIONAL_SLOT_KEYS.has(k));
    if (bare.length) issues.push(`素材空位 ${bare.map((k) => `{{${k}}}`).join("、")} 必须放在 [[ ]] 里`);
  }

  // 空位之外不能写死数据，否则套到别的学生身上就错了；但老师自己意见里明确提到的数字/科目/讲次放行
  const residual = template.replace(SLOT_RE, "");
  const teacherNote = ctx.allowedFromTeacher ?? "";
  let residualForNums = residual;
  if (teacherNote) {
    for (const token of teacherNote.match(/[0-9０-９]+[%％]?/g) ?? []) {
      residualForNums = residualForNums.split(token).join("");
    }
  }
  if (/[0-9０-９%％]/.test(residualForNums)) issues.push("空位之外出现了具体数字或百分比");
  const lessonMatches = residual.match(/第[一二三四五六七八九十百0-9０-９]+[讲课次]/g) ?? [];
  if (lessonMatches.some((m) => !teacherNote.includes(m))) {
    issues.push("空位之外出现了具体讲次");
  }
  const subjects = SUBJECT_NAMES.filter((s) => residual.includes(s) && !teacherNote.includes(s));
  if (subjects.length) issues.push(`空位之外出现了科目名：${subjects.join("、")}`);
  const terms = (ctx.forbiddenTerms ?? []).filter((t) => [...t].length >= 3 && residual.includes(t));
  if (terms.length) issues.push(`空位之外写死了课程内容：${[...new Set(terms)].slice(0, 3).join("、")}`);
  if (/\{\{|\}\}/.test(residual)) issues.push("空位格式不对，应写成 {{key}}");

  const { min, max } = LENGTH_PRESETS[ctx.length];
  let tooShort = 0;
  let tooLong = 0;
  let broken = 0;
  let zeroUnit = 0;
  let wrongHigher = 0;
  let wrongLower = 0;

  const claimsHigher =
    /比[^，。！？]{0,14}(?:\{\{\s*classExitAvg\s*\}\}|全班|班级)[^，。！？]{0,4}(?:更高|高|好|强)|(?:高于|超过|领先)[^，。！？]{0,12}(?:\{\{\s*classExitAvg\s*\}\}|全班|同讲次全班|班级)/.test(
      template,
    );
  const claimsLower =
    /比[^，。！？]{0,14}(?:\{\{\s*classExitAvg\s*\}\}|全班|班级)[^，。！？]{0,4}(?:更低|低|差)|低于[^，。！？]{0,12}(?:\{\{\s*classExitAvg\s*\}\}|全班|同讲次全班|班级)/.test(
      template,
    );
  const parsePct = (v: string | null | undefined) => {
    if (!v) return null;
    const m = v.match(/(\d+(?:\.\d+)?)\s*%/);
    return m ? Number(m[1]) : null;
  };

  if (/\{\{\s*watchedLessons\s*\}\}\s*[讲节]?(?:都)?(?:还)?没看/.test(template)) {
    issues.push("{{watchedLessons}} 是已看讲数，不是没看讲数");
  }

  for (const values of ctx.members) {
    const result = renderTemplate(template, values);
    if (!result.ok) broken += 1;
    if (/(?:^|[^\d])0\s*[讲节次门]/.test(result.text)) zeroUnit += 1;
    const myExit = parsePct(values.exitAvg);
    const clsExit = parsePct(values.classExitAvg);
    if (myExit !== null && clsExit !== null) {
      if (claimsHigher && myExit <= clsExit) wrongHigher += 1;
      if (claimsLower && myExit >= clsExit) wrongLower += 1;
    }
    const len = [...result.text].length;
    if (len < min * 0.85) tooShort += 1;
    if (len > max * 1.15) tooLong += 1;
  }
  if (broken) issues.push(`有 ${broken} 名学生的数据填不进去`);
  if (zeroUnit) issues.push("填入数据后出现了“0讲/0节/0次”这类不自然说法，请改用不用报 0 的说法");
  if (wrongHigher) issues.push("组里不是所有学生的出门测都高于全班平均，不要写死“比全班更高/高于全班”，改写成“和全班平均接近”或直接说学生自己的表现");
  if (wrongLower) issues.push("组里不是所有学生的出门测都低于全班平均，不要写死“比全班更低/低于全班”");
  if (tooShort) issues.push(`有 ${tooShort} 名学生的评语太短（要求 ${min}–${max} 字）`);
  if (tooLong) issues.push(`有 ${tooLong} 名学生的评语太长（要求 ${min}–${max} 字）`);

  return issues;
}

/**
 * 老师手动“改一改”时的宽松校验：
 * 允许老师自由写入具体数字、时间、科目名、讲次或省略 {名字}，
 * 只拦住真正会导致数据填不进去的格式错误，并用老师看得懂的中文标签提示。
 */
export function validateTeacherEdit(
  template: string,
  ctx: { signature: Signature; members: SlotValues[] },
) {
  const issues: string[] = [];
  if (!template.trim()) return ["评语内容不能为空"];

  const used = templateSlots(template);
  for (const key of used) {
    if (!slotDef(key)) {
      issues.push(`不认识的数据标签「{${key}}」，请从下方“插入数据”里点选`);
    }
  }

  const residual = template.replace(SLOT_RE, "");
  if (/\{\{|\}\}/.test(residual)) {
    issues.push("数据标签的括号不完整，请检查是否漏删了一半");
  }
  const unknownBrace = residual.match(/\{([^{}\s]{1,12})\}/);
  if (unknownBrace) {
    issues.push(`不认识的数据标签「{${unknownBrace[1]}}」，请从下方“插入数据”里点选或去掉花括号`);
  }

  const bracketed = protectEmoji(template);
  if ((bracketed.match(/\[\[/g) ?? []).length !== (bracketed.match(/\]\]/g) ?? []).length) {
    issues.push("[[ 和 ]] 需要成对出现，请检查是否漏删了一边");
  }

  // 只在本组真的有学生缺这项数据时，才要求用 [[ ]] 括起来
  const missingByKey = new Map<string, number>();
  for (const values of ctx.members) {
    const result = renderTemplate(template, values);
    if (!result.ok) {
      for (const k of result.missing) {
        missingByKey.set(k, (missingByKey.get(k) ?? 0) + 1);
      }
    }
  }
  for (const [key, count] of missingByKey) {
    const label = slotDef(key)?.label ?? key;
    issues.push(
      `本组有 ${count} 名学生没有「${label}」这项数据，请把包含 {${label}} 的那句话用 [[ 和 ]] 括起来（没有数据的学生会自动省略这句）`,
    );
  }

  return issues;
}
