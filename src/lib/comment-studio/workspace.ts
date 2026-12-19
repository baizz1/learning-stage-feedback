import {
  computeSignature,
  effectiveWeakSubjects,
  signatureKey,
  signatureLabel,
  type Signature,
  type StudentFacts,
  type SubjectFact,
} from "./facts";
import { hashString } from "./knowledge";
import { buildSlotValues, type SlotValues } from "./slots";
import { renderTemplate } from "./template";
import { describeFactsForAi, forbiddenTermsFor } from "./ai-input";
import type { GenerateRequest } from "./prompt";
import type { LengthPreset } from "./template";
import { isFresh } from "./similarity";

/** 页面上一个学生当前的状态（随老师调整薄弱科目而变化） */
export type StudentView = {
  facts: StudentFacts;
  weak: SubjectFact[];
  signature: Signature;
  key: string;
  values: SlotValues;
};

export type Group = {
  key: string;
  signature: Signature;
  label: string;
  members: StudentView[];
};

/** 发给 AI 的名字占位：只用来试填长度，不是真名 */
const NAME_PLACEHOLDER = "某某";

export function buildStudentViews(facts: StudentFacts[], weakOverrides: Record<string, string[]>) {
  return facts.map<StudentView>((f) => {
    const weak = effectiveWeakSubjects(f, weakOverrides[f.studentKey]);
    const signature = computeSignature(f, weak);
    return { facts: f, weak, signature, key: signatureKey(signature), values: buildSlotValues(f, weak) };
  });
}

/** 按情况分组，人多的组排前面 */
export function groupStudents(views: StudentView[]) {
  const map = new Map<string, Group>();
  for (const view of views) {
    const group = map.get(view.key) ?? {
      key: view.key,
      signature: view.signature,
      label: signatureLabel(view.signature),
      members: [],
    };
    group.members.push(view);
    map.set(view.key, group);
  }
  return [...map.values()].sort((a, b) => b.members.length - a.members.length);
}

/** 代表学生：数据最完整的那个 */
export function representativeOf(group: Group) {
  return group.members.reduce((best, m) =>
    m.facts.totalLessons > best.facts.totalLessons ||
    (m.facts.totalLessons === best.facts.totalLessons && m.facts.exitDone > best.facts.exitDone)
      ? m
      : best,
  );
}

const anonymize = (values: SlotValues): SlotValues => ({ ...values, name: NAME_PLACEHOLDER });

export function buildGeneratePayload(
  group: Group,
  options: {
    purpose: string;
    advice: string;
    length: LengthPreset;
    emoji?: boolean;
    audience?: "parent" | "student";
    tone?: "practical" | "warm";
    feedback?: string;
    previous?: string[];
    tweakTarget?: string;
    count?: number;
    examples?: string[];
  },
): GenerateRequest {
  const rep = representativeOf(group);
  return {
    signatureKey: group.key,
    groupSize: group.members.length,
    purpose: options.purpose,
    advice: options.advice,
    feedback: options.feedback,
    previous: options.previous,
    tweakTarget: options.tweakTarget,
    length: options.length,
    factsText: describeFactsForAi(rep.facts, rep.weak),
    sampleValues: anonymize(rep.values),
    members: group.members.slice(0, 80).map((m) => anonymize(m.values)),
    forbiddenTerms: forbiddenTermsFor(group.members.map((m) => m.facts)),
    examples: options.examples,
    count: options.count ?? (options.tweakTarget ? 1 : 3),
    emoji: options.emoji !== false,
    audience: options.audience ?? "parent",
    tone: options.tone ?? "practical",
  };
}

/**
 * 某个学生用哪一条：按学生错开分配，老师点“换一种说法”时往后挪。
 * recent 是这个学生最近几次收到过的模板：和它们太像的先不用（都太像时只好照常轮换）。
 */
export function pickTemplate(templates: string[], view: StudentView, shift: number, recent: string[] = []) {
  if (!templates.length) return null;
  const usable = templates.filter((t) => renderTemplate(t, view.values).ok);
  if (!usable.length) return null;
  const fresh = recent.length ? usable.filter((t) => isFresh(t, recent)) : usable;
  const pool = fresh.length ? fresh : usable;
  const index = (hashString(view.facts.studentKey) + shift) % pool.length;
  return pool[index];
}

/** 评语库里这一类的评语，哪些和组里所有学生最近收到的都不像 */
export function freshLibraryTemplates(texts: string[], members: StudentView[], recentByStudent: Record<string, string[]>) {
  return texts.filter((t) => members.every((m) => isFresh(t, recentByStudent[m.facts.studentKey] ?? [])));
}
