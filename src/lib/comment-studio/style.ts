/**
 * 评语的“AI 腔”检查。查出来的问题会让 AI 改一次，但不会让评语作废
 * （老师仍然能看到、能用），和 template.ts 里的硬性检查分开。
 */

/** 套话、空话、猜原因的说法 */
export const BANNED_PHRASES = [
  "夯实",
  "稳步提升",
  "学习潜力",
  "查漏补缺",
  "知识迁移",
  "有待提高",
  "有待加强",
  "提升空间",
  "进步空间",
  "值得肯定的是",
  "值得表扬的是",
  "总的来说",
  "总体来说",
  "整体来看",
  "总体来看",
  "综上",
  "相信",
  "一定能",
  "再接再厉",
  "继续加油",
  "继续保持",
  "良好的学习习惯",
  "学习状态",
  "更有针对性",
  "扎实",
  "巩固",
  "进一步",
  "持续",
  "全面",
  "有效",
  "没听懂",
  "审题不细",
  "审题不仔细",
  "粗心",
  "基础薄弱",
  "掌握得不够",
  "跟您汇报",
  "如有问题",
  "随时联系",
  "感谢您的",
  "反馈如下",
  "情况如下",
  "汇报一下",
  "惦记",
  "替孩子高兴",
  "为孩子骄傲",
  "累不累",
  "成就感",
  "心里有压力",
  "宝贝",
  "发给我",
  "拍给我",
  "发我",
  "拍照给我",
  "我看完再",
  "我会逐",
  "看数据",
  "拿下",
  "更从容",
];

/** 这些空位都是“数据”，一条评语里堆太多就成了播报 */
const DATA_SLOT_RE = /\{\{\s*(lessonRange|totalLessons|watchedLessons|missedCount|exitAvg|classExitAvg|exitMissingCount|[\w]+\.exit|[\w]+\.classExit)\s*\}\}/g;

/**
 * 微信表情：评语里写成文字代码，复制到微信后会显示成微信自带的表情。
 * 只用这几个，并且要紧跟在一句话的最后一个字后面（代替句号）。
 */
export const WECHAT_EMOJI = [
  { code: "强", unicode: "👍", use: "肯定做得好的地方", example: "出门测都按时交了[强]" },
  { code: "加油", unicode: "💪", use: "鼓励孩子接下来去做某件事", example: "这周先把这讲补上[加油]" },
  { code: "握手", unicode: "🤝", use: "请家长督促孩子、或告诉家长有事可以找你", example: "您有空时帮忙督促一下[握手]" },
] as const;

const EMOJI_CODES: readonly string[] = WECHAT_EMOJI.map((e) => e.code);
/** 评语里出现的微信表情代码 */
export const WECHAT_EMOJI_RE = new RegExp(`\\[(${EMOJI_CODES.join("|")})\\]`, "g");
/**
 * 复制给家长时把 [强] 这类代码换成通用表情（👍💪🤝）。
 * 网页只能往剪贴板写纯文字，[强] 粘到企业微信里始终是文字；通用表情在微信、企业微信里都能正常显示。
 * 评语内部仍存代码，AI 写评语的规则和查重都按代码来。
 */
export function toUnicodeEmoji(text: string) {
  return text.replace(WECHAT_EMOJI_RE, (_, code: string) => WECHAT_EMOJI.find((e) => e.code === code)?.unicode ?? `[${code}]`);
}

/** 常见的其他微信表情代码（不在允许范围内） */
const OTHER_WECHAT_RE = /\[(微笑|呲牙|愉快|偷笑|憨笑|鼓掌|玫瑰|抱拳|OK|胜利|拳头|爱心|太阳|耶|庆祝|合十|奋斗|好的|666|赞|弱)\]/g;

const PROTECT_BASE = 0xe100;
/**
 * 表情代码的方括号会和模板里的 [[ ]] 混在一起（比如“很好[强]]]”），
 * 解析模板前先把表情代码换成一个私用区字符，解析完再换回来。
 */
export function protectEmoji(text: string) {
  return text.replace(WECHAT_EMOJI_RE, (_, code: string) => String.fromCharCode(PROTECT_BASE + EMOJI_CODES.indexOf(code)));
}
export function restoreEmoji(text: string) {
  return text.replace(/[\ue100-\ue1ff]/g, (ch) => {
    const code = EMOJI_CODES[ch.charCodeAt(0) - PROTECT_BASE];
    return code ? `[${code}]` : "";
  });
}

const UNICODE_EMOJI_RE = /\p{Extended_Pictographic}/gu;
const PARTICLE_RE = /[哈哦呀啦呢嘛]/g;
/** 表情前面不能是标点（说明被句号隔开了，或者放在了句首） */
const BEFORE_BAD = /[。！？!?，,、；;：:\s\[\]]/;
/** 表情后面不再跟句号、逗号 */
const AFTER_BAD = /[。，,；;]/;

function emojiIssues(text: string, emojiOn: boolean) {
  const issues: string[] = [];
  const unicode = text.match(UNICODE_EMOJI_RE) ?? [];
  const others = text.match(OTHER_WECHAT_RE) ?? [];
  const codes = [...text.matchAll(WECHAT_EMOJI_RE)];
  const allowed = WECHAT_EMOJI.map((e) => `[${e.code}]`).join("");

  if (!emojiOn) {
    if (unicode.length || others.length || codes.length) issues.push("老师要求不用表情，请删掉表情");
    return issues;
  }
  if (unicode.length) issues.push(`不要用 ${unicode.slice(0, 2).join("")} 这类手机表情符号，改用微信表情 ${allowed}`);
  if (others.length) issues.push(`只用这几个微信表情：${allowed}`);
  // 连在一起的同一个表情算一处（[强][强][强]），最多连 3 个，整条最多一处连 3 个
  const runs: { code: string; count: number; start: number; end: number; mixed: boolean }[] = [];
  for (const m of codes) {
    const last = runs[runs.length - 1];
    if (last && last.end === m.index) {
      if (last.code !== m[1]) last.mixed = true;
      last.count += 1;
      last.end = m.index! + m[0].length;
    } else {
      runs.push({ code: m[1], count: 1, start: m.index!, end: m.index! + m[0].length, mixed: false });
    }
  }
  if (!runs.length) issues.push(`每条加 2～3 处微信表情（${allowed}）`);
  if (runs.length > 3) issues.push(`微信表情放的地方太多（${runs.length} 处），2～3 处就够`);
  if (runs.some((r) => r.mixed)) issues.push("连在一起的表情要是同一个，比如[强][强]，不要把不同表情挤在一起");
  if (runs.some((r) => r.count > 3)) issues.push("同一个表情最多连写 3 个");
  if (runs.filter((r) => r.count === 3).length > 1) issues.push("连写 3 个的表情一条最多一处，其他地方用 1 个，不然像机器人");

  let misplaced = false;
  for (const r of runs) {
    const before = text.slice(0, r.start).replace(/\{\{\s*[\w.]+\s*\}\}$/, "数");
    const prev = before.slice(-1);
    const next = text.charAt(r.end);
    if (!prev || BEFORE_BAD.test(prev) || before.endsWith("您好") || AFTER_BAD.test(next)) misplaced = true;
  }
  if (misplaced) {
    issues.push("微信表情要紧贴在一句话最后一个字后面、代替句号，例如“这点很好[强]下一句……”；不要放在句首或问候语后面，前后都不要有句号、逗号");
  }
  return issues;
}

/** 开头交代“这是什么反馈”时常用的说法 */
export const INTRO_RE = /反馈|情况|表现|说一下|说说|聊聊|聊一下|讲一下|同步一下|汇总/;

/**
 * 开头要先让家长知道这条消息说的是什么（“这是某某这阶段的学习反馈”）。
 * 只看“您好”后面的一小段：老师要求加在开头的话也在这一段里，不会误判。
 */
export function openingIssues(text: string, audience: "parent" | "student" = "parent") {
  const greet = audience === "student" ? "你好" : "您好";
  const at = text.indexOf(greet);
  const head = (at >= 0 ? text.slice(at + greet.length) : text).replace(/\{\{\s*[\w.]+\s*\}\}/g, "某某").slice(0, 60);
  const firstTwo = head.split(/[。！!？?\n]|\[[^\]]{1,4}\]/).slice(0, 2).join("。");
  if (INTRO_RE.test(firstTwo)) return [];
  return [
    audience === "student"
      ? "开头先用一句话告诉同学这是什么反馈，比如“{{name}}同学你好，跟你说一下这阶段的学习情况。”，再说具体的事"
      : "开头先用一句话告诉家长这是什么反馈，比如“{{name}}家长您好，跟您说一下{{name}}这阶段的学习情况。”，再说具体的事",
  ];
}

/**
 * 请家长帮忙只限“提醒、督促孩子做学习上的事”。
 * 让家长亲自参与（听孩子讲题、问孩子记下哪一步、给孩子留出时间、陪孩子……）太理想化，老师不喜欢。
 */
const PARENT_CHORE_RE =
  /听孩子[^，。！？]{0,4}(?:说|讲)|(?:讲|说)给(?:您|家长|你)听|(?:给|帮|替)孩子(?:留|空|腾|安排|创造)|留(?:出)?(?:一小段|一段|一点|点|些)?(?:安静|完整)?(?:的)?(?:时间|空间)|不被打扰|陪(?:着)?孩子|问(?:问)?孩子[^，。！？]{0,6}(?:记|讲|哪一步|哪步|学到|学了什么|错在)|(?:看|翻|检查)(?:一?下|一眼)?孩子的(?:笔记|错题|本子|作业)/;

export function styleIssues(text: string, options: { emoji: boolean; audience?: "parent" | "student" }) {
  const audience = options.audience ?? "parent";
  const issues: string[] = [];
  const dataSlots = new Set((text.match(DATA_SLOT_RE) ?? []).map((m) => m.replace(/[{}\s]/g, "")));
  if (dataSlots.size > 3) issues.push(`数据列得太多（${[...dataSlots].join("、")}），只留最要紧的一两个，多写关心和具体建议`);
  const plain = text.replace(/\{\{\s*[\w.]+\s*\}\}/g, "");

  const banned = BANNED_PHRASES.filter((p) => plain.includes(p));
  if (banned.length) issues.push(`有套话或空话：${banned.slice(0, 5).join("、")}，请换成具体的事或删掉`);

  issues.push(...emojiIssues(text, options.emoji));

  if (audience === "student") {
    if (/家长|麻烦您|督促孩子/.test(plain)) {
      issues.push("这是发给学生本人的评语，用“你”直接跟学生说话，不要出现“家长”“麻烦您”“督促孩子”");
    }
  } else {
    if (/请您(?!放心)/.test(plain)) issues.push("请家长帮忙时用“麻烦您……”或“您有空时……”，不要用“请您……”，比如“麻烦您这周督促孩子把待交的出门测交齐”");

    const chore = plain.match(PARENT_CHORE_RE);
    if (chore) issues.push(`“${chore[0]}”是在让家长亲自参与学习过程，太理想化了。请家长只能是提醒、督促孩子做一件学习上的事（补课、交出门测、重做错题、完成作业），或者干脆不请家长做事`);
  }

  const particles = plain.match(PARTICLE_RE) ?? [];
  if (particles.length > 3) issues.push("语气词（哈、哦、呀、啦）太多，顺口的地方留一处就够");

  return issues;
}
