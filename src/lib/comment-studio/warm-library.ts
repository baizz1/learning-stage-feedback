import type { Signature } from "./facts";

export type WarmTag = "weak" | "noexit" | "absent" | "steady" | "strong" | "allwatch";
export type WarmAngle = "firm" | "experience" | "praise" | "trust" | "direct";

export type WarmSentence = {
  id: string;
  angle: WarmAngle;
  audience: "both" | "parent" | "student";
  tags: WarmTag[];
  text: string;
  /** 用于避重检测的特征短语 */
  keyPhrase: string;
};

export type WarmQuote = {
  id: string;
  tags: WarmTag[];
  text: string;
  keyPhrase: string;
};

/** 15 条语重心长 · 真实老师口吻（朴实、真诚、有态度，按 5 种角度分布） */
export const WARM_SENTENCES: WarmSentence[] = [
  // 1. 温和但有态度
  {
    id: "s1",
    angle: "firm",
    audience: "both",
    tags: ["weak"],
    text: "老师知道刚接触这部分确实有难度，有难度咱们应该是努力克服，而不是逃避；不适应是正常的，咱们一步步把它理顺。",
    keyPhrase: "努力克服，而不是逃避",
  },
  {
    id: "s2",
    angle: "firm",
    audience: "both",
    tags: ["weak"],
    text: "学习碰到不想碰的科目很正常，但越躲越会变成心病；不如这周就正面碰它一回，先把最基础的两道题做明白。",
    keyPhrase: "越躲越会变成心病",
  },
  {
    id: "s3",
    angle: "firm",
    audience: "both",
    tags: ["weak"],
    text: "平时考差一点没关系，怕的是考完直接翻篇、不想回头看；肯把错题再拿起来看一遍，这份态度比这次的分数重要得多。",
    keyPhrase: "怕的是考完直接翻篇",
  },

  // 2. 过来人经验
  {
    id: "s4",
    angle: "experience",
    audience: "both",
    tags: ["weak", "steady"],
    text: "我带过不少高一学生，刚上手觉得吃力的大有人在；真正拉开差距的，往往不是谁一开始就懂，而是谁愿意多回头看那两遍。",
    keyPhrase: "真正拉开差距的",
  },
  {
    id: "s5",
    angle: "experience",
    audience: "both",
    tags: ["weak"],
    text: "高中很多内容都是这样，第一遍听着发懵，自己动手写两遍、卡住再问一句，慢慢就通了，别急着否定自己。",
    keyPhrase: "第一遍听着发懵",
  },
  {
    id: "s6",
    angle: "experience",
    audience: "parent",
    tags: ["noexit"],
    text: "很多孩子不是不会，是平时只听不写，到了考场才觉得手生；这周把该交的出门测老老实实写完，手感慢慢就出来了。",
    keyPhrase: "平时只听不写",
  },

  // 3. 实实在在的认可
  {
    id: "s7",
    angle: "praise",
    audience: "both",
    tags: ["allwatch", "steady", "strong"],
    text: "这阵子学校事多，能一讲不落地把课和测验跟完，这份自觉其实挺难得的，老师都看在眼里。",
    keyPhrase: "这份自觉其实挺难得",
  },
  {
    id: "s8",
    angle: "praise",
    audience: "parent",
    tags: ["steady", "strong"],
    text: "比起考了一次高分，我更欣慰的是孩子每次都能把该交的按时交上来——做事有头有尾，学什么都不会差。",
    keyPhrase: "做事有头有尾",
  },
  {
    id: "s9",
    angle: "praise",
    audience: "parent",
    tags: ["steady", "strong"],
    text: "能把这阶段的课都踏踏实实跟下来，说明孩子心里是有数的；接下来遇到绕一点的题多停一分钟想想，会更扎实。",
    keyPhrase: "说明孩子心里是有数的",
  },

  // 4. 给信任、松绑
  {
    id: "s10",
    angle: "trust",
    audience: "parent",
    tags: ["weak", "steady"],
    text: "家长也不用太着急，高一打底本来就需要一点时间，孩子只要方向没偏、肯一步步改，后面都会慢慢显出来。",
    keyPhrase: "高一打底本来就需要一点时间",
  },
  {
    id: "s11",
    angle: "trust",
    audience: "parent",
    tags: ["weak"],
    text: "孩子其实心里比咱们还想学好，有时候只是卡在一个小地方没转过弯；平时少催两句，有实在想不通的题让他直接来问我。",
    keyPhrase: "心里比咱们还想学好",
  },
  {
    id: "s12",
    angle: "trust",
    audience: "both",
    tags: ["absent"],
    text: "落下的课不用想着一天补完，越急越容易烦；这周先安安心心补上最早那两讲，把节奏重新接上就行。",
    keyPhrase: "不用想着一天补完",
  },

  // 5. 简短直白
  {
    id: "s13",
    angle: "direct",
    audience: "student",
    tags: ["weak"],
    text: "难归难，但每弄懂一道不会的题，你就真的比昨天强了一点；这周先把这一讲的错题过一遍。",
    keyPhrase: "真的比昨天强了一点",
  },
  {
    id: "s14",
    angle: "direct",
    audience: "student",
    tags: ["weak", "absent", "noexit"],
    text: "成绩有波动太正常了，别因为这一回没考好就怀疑自己，把该补的补上，下次咱们再看。",
    keyPhrase: "别因为这一回没考好就怀疑自己",
  },
  {
    id: "s15",
    angle: "direct",
    audience: "both",
    tags: ["steady", "strong"],
    text: "这阶段稳住了，别松劲；越是觉得自己顺手的时候，越要多留意那些拿不准的细节。",
    keyPhrase: "越是觉得自己顺手的时候",
  },
];

/** 15 条朴素经典名句 */
export const WARM_QUOTES: WarmQuote[] = [
  { id: "q1", tags: ["allwatch", "steady", "absent"], text: "日日行，不怕千万里；常常做，不怕千万事。", keyPhrase: "不怕千万里" },
  { id: "q2", tags: ["steady", "strong", "weak"], text: "立志欲坚不欲锐，成功在久不在速。", keyPhrase: "成功在久不在速" },
  { id: "q3", tags: ["weak", "absent", "steady"], text: "骐骥一跃，不能十步；驽马十驾，功在不舍。", keyPhrase: "功在不舍" },
  { id: "q4", tags: ["weak", "steady", "strong"], text: "怕什么真理无穷，进一寸有一寸的欢喜。", keyPhrase: "进一寸有一寸的欢喜" },
  { id: "q5", tags: ["absent", "steady", "noexit"], text: "不积跬步，无以至千里。", keyPhrase: "不积跬步" },
  { id: "q6", tags: ["weak", "steady"], text: "书不记，熟读可记；义不精，细思可精。", keyPhrase: "细思可精" },
  { id: "q7", tags: ["noexit", "weak"], text: "纸上得来终觉浅，绝知此事要躬行。", keyPhrase: "绝知此事要躬行" },
  { id: "q8", tags: ["weak", "strong"], text: "学贵有疑，小疑则小进，大疑则大进。", keyPhrase: "学贵有疑" },
  { id: "q9", tags: ["weak"], text: "知不足，然后能自反也；知困，然后能自强也。", keyPhrase: "知不足，然后能自反" },
  { id: "q10", tags: ["weak", "steady"], text: "学而不思则罔，思而不学则殆。", keyPhrase: "学而不思则罔" },
  { id: "q11", tags: ["weak", "absent"], text: "道阻且长，行则将至。", keyPhrase: "道阻且长" },
  { id: "q12", tags: ["weak"], text: "千淘万漉虽辛苦，吹尽狂沙始到金。", keyPhrase: "吹尽狂沙始到金" },
  { id: "q13", tags: ["absent", "noexit"], text: "凡事预则立，不预则废。", keyPhrase: "凡事预则立" },
  { id: "q14", tags: ["absent"], text: "往者不可谏，来者犹可追。", keyPhrase: "来者犹可追" },
  { id: "q15", tags: ["strong", "steady"], text: "行百里者半九十。", keyPhrase: "行百里者半九十" },
];

function tagsForSignature(sig: Signature): Set<WarmTag> {
  const tags = new Set<WarmTag>();
  if (sig.watch === "all") tags.add("allwatch");
  if (sig.watch === "some" || sig.watch === "none") tags.add("absent");
  if (sig.perf === "weak1" || sig.perf === "weak2") tags.add("weak");
  if (sig.perf === "noexit") tags.add("noexit");
  if (sig.perf === "steady") tags.add("steady");
  if (sig.perf === "strong") tags.add("strong");
  return tags;
}

function shuffle<T>(arr: T[], random: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 按学生情况、发送对象动态抽取走心素材，并自动避开 recent 里已用过的句子/名句。
 * 每次返回 2 条不同角度的老师真心话 + 2 句不重复的名句，既省 token 又能多轮不撞句。
 */
export function pickWarmMaterials(
  sig: Signature,
  audience: "parent" | "student" = "parent",
  recent: string[] = [],
  random: () => number = Math.random,
) {
  const tags = tagsForSignature(sig);
  const recentJoined = recent.join("\n");

  const audienceOk = (s: WarmSentence) => s.audience === "both" || s.audience === audience;
  const tagMatch = <T extends { tags: WarmTag[] }>(item: T) => item.tags.some((t) => tags.has(t));
  const isFreshItem = <T extends { keyPhrase: string }>(item: T) => !recentJoined.includes(item.keyPhrase);

  const sentencePool = WARM_SENTENCES.filter(audienceOk);
  const matchedSentences = sentencePool.filter(tagMatch);
  const sCandidates = matchedSentences.length >= 2 ? matchedSentences : sentencePool;
  const freshSentences = sCandidates.filter(isFreshItem);
  const sSource = shuffle(freshSentences.length >= 2 ? freshSentences : sCandidates, random);

  // 尽量挑 2 条不同角度的真心话
  const pickedSentences: WarmSentence[] = [];
  const usedAngles = new Set<WarmAngle>();
  for (const s of sSource) {
    if (pickedSentences.length >= 2) break;
    if (usedAngles.has(s.angle)) continue;
    pickedSentences.push(s);
    usedAngles.add(s.angle);
  }
  for (const s of sSource) {
    if (pickedSentences.length >= 2) break;
    if (!pickedSentences.includes(s)) pickedSentences.push(s);
  }

  const matchedQuotes = WARM_QUOTES.filter(tagMatch);
  const qCandidates = matchedQuotes.length >= 2 ? matchedQuotes : WARM_QUOTES;
  const freshQuotes = qCandidates.filter(isFreshItem);
  const qSource = shuffle(freshQuotes.length >= 2 ? freshQuotes : qCandidates, random);
  const pickedQuotes = qSource.slice(0, 2);

  return {
    sentences: pickedSentences.map((s) => s.text),
    quotes: pickedQuotes.map((q) => q.text),
  };
}
