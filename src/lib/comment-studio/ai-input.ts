import { pct, type StudentFacts, type SubjectFact } from "./facts";
import { missingExitSubjectsText, reviewLessonsText } from "./slots";

/** 把代表学生的事实写成给 AI 看的文字。不含姓名、学号。 */
export function describeFactsForAi(facts: StudentFacts, weakSubjects: SubjectFact[]) {
  const weakSet = new Set(weakSubjects.map((s) => s.subject));
  const lines: string[] = [];
  lines.push(
    `讲次范围：第${facts.lessonStart}—${facts.lessonEnd}讲；所学科目：${facts.subjects.map((s) => s.subject).join("、")}`,
  );
  lines.push(`观看：共 ${facts.totalLessons} 讲，看了 ${facts.watchedLessons} 讲，没看 ${facts.missedLessons} 讲`);
  const missingExitSubjects = missingExitSubjectsText(facts);
  lines.push(
    facts.exitConfigured
      ? `出门测：应交 ${facts.exitConfigured} 次，交了 ${facts.exitDone} 次${missingExitSubjects ? `（未完成科目：${missingExitSubjects}）` : "（全部已交）"}；已交的平均 ${pct(facts.exitAvg)}，全班同样讲次平均 ${pct(facts.classAvg)}`
      : "出门测：本阶段没有布置",
  );
  const review = reviewLessonsText(facts);
  lines.push(review ? `已交但低于70%、需要回看的讲次（从低到高）：${review}` : "已交的出门测没有低于70%的讲次");
  for (const subject of facts.subjects) {
    const parts = [
      `${subject.subject}：看了 ${subject.watchedCount}/${subject.lessons.length} 讲`,
      subject.missed.length ? `没看 ${subject.missed.map((l) => `第${l.lessonNumber}讲`).join("、")}` : "",
      subject.exitDone ? `出门测平均 ${pct(subject.exitAvg)}（全班 ${pct(subject.classAvg)}）` : "出门测没有成绩",
      weakSet.has(subject.subject) ? "【薄弱科目】" : "",
    ].filter(Boolean);
    lines.push(`- ${parts.join("，")}`);
    if (weakSet.has(subject.subject) && subject.worstLesson) {
      const l = subject.worstLesson;
      lines.push(`  最需要补的一讲：第${l.lessonNumber}讲「${l.shortName}」，出门测 ${pct(l.exitRate)}（全班 ${pct(l.classAvg)}）`);
      if (subject.material) {
        const m = subject.material;
        lines.push(
          `  素材：知识点「${m.knowledgePoint}」${m.mistake ? `；常见问题：${m.mistake}` : ""}${m.advice ? `；建议：${m.advice}` : ""}`,
        );
      }
    }
  }
  return lines.join("\n");
}

/** 不允许写死在模板里的课程内容（课名、知识点） */
export function forbiddenTermsFor(facts: StudentFacts[]) {
  const terms = new Set<string>();
  for (const f of facts) {
    for (const s of f.subjects) {
      for (const l of s.lessons) if ([...l.shortName].length >= 3) terms.add(l.shortName);
      if (s.material?.knowledgePoint) terms.add(s.material.knowledgePoint);
    }
  }
  return [...terms].slice(0, 200);
}
