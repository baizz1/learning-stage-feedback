/**
 * 每条评语的“写法”：开头怎么切入、怎么收尾、怎么请家长帮忙、学习方法从哪个角度说。
 * 由程序挑（优先挑这些学生最近没用过的），AI 照着写。
 * 光靠提示 AI“换个说法”不够：它只会换近义词，骨架还是同一个，家长一眼能看出来。
 */

export type PlanDim = "open" | "end" | "ask" | "method";
export type Plan = Record<PlanDim, string>;
type Option = { id: string; text: string };

export const PLAN_OPTIONS: Record<PlanDim, Option[]> = {
  open: [
    { id: "praise", text: "交代完这是什么反馈后，先具体肯定孩子做到的一件事，再顺着它转到要说的事（比如“既然课都跟上了，这周就可以……”）" },
    { id: "issue", text: "交代完这是什么反馈后，开门见山先说最需要处理的那件事，以及为什么值得先管它" },
    { id: "plan", text: "交代完这是什么反馈后，先用一句话点明这阶段最要紧的一件事（比如“这阶段最要紧的是把落下的课补上”），再说为什么、怎么做" },
    { id: "notice", text: "交代完这是什么反馈后，先说你留意到孩子的一个具体地方（某一讲或某一科）和它说明了什么，直接说事，不要写“我看数据时注意到”这类话" },
  ],
  end: [
    { id: "ask", text: "最后告诉家长孩子有不懂的可以来找你，用你自己的话说，不要写成“哪一步卡住了直接问我”" },
    { id: "parent", text: "最后以请家长督促孩子做一件具体的学习上的事收尾（比如补课、交出门测、重做错题），这条不要再写“有不懂的问我”" },
    { id: "cheer", text: "最后以对孩子的一句具体鼓励收尾（说清鼓励他把什么做到），这条不要再写“有不懂的问我”" },
    { id: "next", text: "最后用一句话说这样做的好处（做完能看出什么、后面会轻松在哪），不要把前面的办法再说一遍，这条不要再写“有不懂的问我”" },
  ],
  ask: [
    { id: "mafan", text: "请家长帮忙时用“麻烦您……”（比如“麻烦您这周督促孩子把待交的出门测交齐”），但不要写“麻烦您提醒孩子”这个说法" },
    { id: "youkong", text: "请家长帮忙时用“您有空时……”" },
    { id: "none", text: "这条不请家长做事，直接说孩子接下来做什么" },
  ],
  method: [
    { id: "redo", text: "错题遮住答案再做一遍" },
    { id: "replay", text: "回看回放里讲到这类题的那一段" },
    { id: "example", text: "先不看讲解，把这讲的例题自己做一遍，卡住的地方再回去听" },
    { id: "note", text: "把错在哪一步记下来，下次做同类题前先看一眼" },
  ],
};

const DIMS: PlanDim[] = ["open", "end", "ask", "method"];

export function isPlan(value: unknown): value is Plan {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return DIMS.every((d) => typeof v[d] === "string" && PLAN_OPTIONS[d].some((o) => o.id === v[d]));
}

/**
 * 挑 count 种写法：每一项都优先用最近用得最少的选项，同样少的随机挑；
 * 几条之间各不相同。
 */
export function pickPlans(count: number, used: Plan[], random: () => number = Math.random): Plan[] {
  const order = {} as Record<PlanDim, string[]>;
  for (const dim of DIMS) {
    const counts = new Map(PLAN_OPTIONS[dim].map((o) => [o.id, 0]));
    for (const p of used) if (counts.has(p[dim])) counts.set(p[dim], counts.get(p[dim])! + 1);
    order[dim] = PLAN_OPTIONS[dim]
      .map((o) => ({ id: o.id, n: counts.get(o.id)!, r: random() }))
      .sort((a, b) => a.n - b.n || a.r - b.r)
      .map((o) => o.id);
  }
  return Array.from({ length: count }, (_, i) => {
    const plan = Object.fromEntries(DIMS.map((d) => [d, order[d][i % order[d].length]])) as Plan;
    // 收尾要请家长配合，那就不能是“不请家长做事”
    if (plan.end === "parent" && plan.ask === "none") plan.ask = order.ask.find((a) => a !== "none")!;
    return plan;
  });
}

const optionText = (dim: PlanDim, id: string) => PLAN_OPTIONS[dim].find((o) => o.id === id)?.text ?? "";

export function describePlan(plan: Plan) {
  return [
    `开头：${optionText("open", plan.open)}`,
    `收尾：${optionText("end", plan.end)}`,
    `请家长：${optionText("ask", plan.ask)}`,
    `学习方法优先从这个角度说：${optionText("method", plan.method)}（和这个孩子要处理的事对不上时，比如要说的是补课、补交出门测，就换成对得上的办法，不要硬套）`,
  ].join("；");
}

/** 收尾不是“有问题找我”的，最后一两句就不该再出现“问我/找我” */
export function planIssues(text: string, plan: Plan | undefined) {
  if (!plan) return [];
  const issues: string[] = [];
  const tail = text.replace(/\[[^\]]{1,4}\]/g, "").trim().slice(-30);
  if (plan.end !== "ask" && /问我|找我|和我说|跟我说|联系我/.test(tail)) {
    issues.push(`这条要求的收尾是：${optionText("end", plan.end)}；现在最后还是“有问题找我”，改掉`);
  }
  return issues;
}
