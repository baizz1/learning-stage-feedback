import { NextResponse } from "next/server";
import { chatJson, LlmError } from "@/lib/comment-studio/llm";
import {
  buildGenerateMessages,
  buildRepairMessages,
  parseCandidates,
  readSignature,
  type GenerateRequest,
} from "@/lib/comment-studio/prompt";
import { LENGTH_PRESETS, validateTemplate } from "@/lib/comment-studio/template";
import { openingIssues, styleIssues } from "@/lib/comment-studio/style";
import type { SlotValues } from "@/lib/comment-studio/slots";
import { phraseIssues, repetitionIssues } from "@/lib/comment-studio/similarity";
import { pickPlans, planIssues, type Plan } from "@/lib/comment-studio/plans";
import { applyRules, extractRules, ruleIssues, stripRulePhrases } from "@/lib/comment-studio/teacher-rules";
import { recentPlansFor, recentTemplatesFor } from "@/lib/server/archive";
import { withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const str = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

function cleanValues(value: unknown): SlotValues {
  if (!value || typeof value !== "object") return {};
  const out: SlotValues = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 60)) {
    out[k.slice(0, 40)] = typeof v === "string" ? v.slice(0, 120) : null;
  }
  return out;
}

function readRequest(body: Record<string, unknown>): GenerateRequest {
  const length = str(body.length, 10) as GenerateRequest["length"];
  const req: GenerateRequest = {
    signatureKey: str(body.signatureKey, 40),
    groupSize: Math.max(1, Math.min(9999, Number(body.groupSize) || 1)),
    purpose: str(body.purpose, 120),
    advice: str(body.advice, 800),
    feedback: str(body.feedback, 400),
    previous: Array.isArray(body.previous) ? body.previous.slice(0, 5).map((t) => str(t, 1200)) : [],
    length: length in LENGTH_PRESETS ? length : "medium",
    factsText: str(body.factsText, 6000),
    sampleValues: cleanValues(body.sampleValues),
    members: Array.isArray(body.members) ? body.members.slice(0, 80).map(cleanValues) : [],
    forbiddenTerms: Array.isArray(body.forbiddenTerms) ? body.forbiddenTerms.slice(0, 200).map((t) => str(t, 40)) : [],
    examples: Array.isArray(body.examples) ? body.examples.slice(0, 3).map((t) => str(t, 1200)) : [],
    count: Math.max(1, Math.min(4, Number(body.count) || 3)),
    emoji: body.emoji !== false,
    audience: body.audience === "student" ? "student" : "parent",
    tone: body.tone === "warm" ? "warm" : "practical",
    tweakTarget: str(body.tweakTarget, 1200) || undefined,
  };
  readSignature(req);
  if (!req.factsText) throw new Error("缺少学生数据");
  if (!req.members.length) req.members = [req.sampleValues];
  return req;
}

export const POST = withUser(async (user, request) => {
  let req: GenerateRequest;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
    req = readRequest(body);
  } catch (error) {
    return NextResponse.json({ error: `请求内容不对：${(error as Error).message}` }, { status: 400 });
  }

  // 差异化：服务器自己从存档里查这一组学生最近几次收到的评语（已去掉姓名），写进提示词
  const window = Math.max(0, Math.min(5, Number(body.avoidWindow) || 0));
  let usedPlans: Plan[] = [];
  if (window > 0 && Array.isArray(body.avoidKeys)) {
    const keys = body.avoidKeys.filter((k): k is string => typeof k === "string").slice(0, 200);
    const excludeBatchId = typeof body.batchId === "string" ? body.batchId : undefined;
    req.recent = recentTemplatesFor(user.id, keys, window, { excludeBatchId, limit: 6 });
    usedPlans = recentPlansFor(user.id, keys, window, { excludeBatchId });
  }
  const isTweak = Boolean(req.tweakTarget);
  const isStudent = req.audience === "student";
  // 每条的写法由程序挑：单条微调或学生版不套家长写法骨架
  req.plans = isTweak || isStudent ? undefined : pickPlans(req.count ?? 3, usedPlans);

  const sig = readSignature(req);
  // 老师的意见最优先：程序自己的检查不能和老师的意见“打架”
  const teacherAsked = Boolean(req.feedback?.trim());
  const teacherText = `${req.advice}\n${req.feedback ?? ""}`;
  const ctx = {
    signature: sig,
    members: req.members,
    length: req.length,
    forbiddenTerms: req.forbiddenTerms,
    allowedFromTeacher: teacherText,
  };
  // 老师点名要加的原话、不许出现的说法：必须做到，做不到程序补上
  const rules = extractRules(req.advice, req.feedback);
  req.rules = rules;
  // 老师提了意见（比如“再短一点”）、单条微调、走心风格或要求加句子，字数适当放宽
  const skipLength = teacherAsked || isTweak || req.tone === "warm" || rules.length > 0;
  // 老师说了开头、结尾怎么写，或学生版/单条微调，不再按程序挑的家长写法去纠正
  const skipPlan = isTweak || isStudent || teacherAsked || /开头|结尾|收尾|结束|最后一句|问我|找我|请您|麻烦/.test(teacherText);
  // 硬性问题（空位错、写死数据）会让评语作废；AI 腔问题只用来让模型返工
  const check = (text: string) => [
    ...validateTemplate(text, ctx).filter((p) => !(skipLength && (p.includes("太短") || p.includes("太长")))),
    ...ruleIssues(text, rules),
    ...(isStudent && /家长|麻烦您|督促孩子/.test(text) ? ["发给学生本人的评语不能出现“家长”“麻烦您”“督促孩子”，请改成“{{name}}同学你好”和“你”"] : []),
  ];
  const recent = isTweak ? [] : (req.recent ?? []);
  // 老师统一要求的句子每次都一样，比较“和上次像不像”时不算
  const recentPlain = recent.map((t) => stripRulePhrases(t, rules));
  const style = (text: string, plan?: Plan) => [
    // 老师自己要求写“请您”时，不再按“改成麻烦您”去纠正
    ...styleIssues(text, { emoji: req.emoji !== false, audience: req.audience }).filter((i) => !(/请您/.test(teacherText) && i.includes("不要用“请您"))),
    ...openingIssues(text, req.audience),
    ...repetitionIssues(stripRulePhrases(text, rules), recentPlain),
    ...phraseIssues(stripRulePhrases(text, rules), recentPlain),
    ...(skipPlan ? [] : planIssues(text, plan)),
  ];
  const score = (c: { issues: string[]; style: string[] }) => c.issues.length * 10 + c.style.length;

  try {
    const started = Date.now();
    const first = await chatJson(buildGenerateMessages(req));
    let candidates = parseCandidates(first.data)
      .slice(0, req.count)
      .map((c, i) => {
        const plan = req.plans?.[i];
        return { ...c, plan, issues: check(c.text), style: style(c.text, plan) };
      });

    // 没通过检查的（包括 AI 腔），带着问题让模型改一次
    const failed = candidates
      .filter((c) => c.issues.length || c.style.length)
      .map((c) => ({ text: c.text, plan: c.plan, issues: [...c.issues, ...c.style] }));
    if (failed.length) {
      try {
        const repaired = parseCandidates((await chatJson(buildRepairMessages(req, failed))).data);
        let i = 0;
        candidates = candidates.map((c) => {
          if (!c.issues.length && !c.style.length) return c;
          const fix = repaired[i++];
          if (!fix) return c;
          const next = { text: fix.text, angle: "", plan: c.plan, issues: check(fix.text), style: style(fix.text, c.plan) };
          return score(next) <= score(c) ? next : c;
        });
      } catch (error) {
        console.error("[generate] repair failed", (error as Error).message);
      }
    }

    // 返工后还没做到老师点名要加的句子：程序直接补上
    if (rules.length) {
      candidates = candidates.map((c) => {
        if (!ruleIssues(c.text, rules).length) return c;
        const text = applyRules(c.text, rules);
        return { ...c, text, issues: check(text), style: style(text, c.plan) };
      });
    }

    return NextResponse.json({ candidates, model: first.model, elapsedMs: Date.now() - started, avoided: recent.length });
  } catch (error) {
    const message = error instanceof LlmError ? error.message : "生成失败，请稍后再试。";
    if (!(error instanceof LlmError)) console.error("[generate]", error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
});
