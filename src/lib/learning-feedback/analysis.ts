import type {
  LearningFeedbackRow,
  LessonSelection,
  StudentFeedbackAnalysis,
  SubjectPerformanceSummary,
} from "./types";

export type ParentFeedbackMode =
  | "template"
  | "concise"
  | "progress"
  | "detailed"
  | "completion";
export type DetailedFeedbackAudience = "parent" | "student";

export type TemplateSubjectJudgmentDetail = {
  subject: string;
  label: "优势科目" | "薄弱科目" | "中间科目" | "相对优势科目" | "相对薄弱科目";
  reason: string;
};

export const COMPLETION_FEEDBACK_SUBJECTS = [
  "语文",
  "数学",
  "英语",
  "物理",
  "化学",
  "生物",
  "政治",
  "历史",
] as const;

export type CompletionFeedbackSubject =
  (typeof COMPLETION_FEEDBACK_SUBJECTS)[number];

export type CompletionFeedbackBasis =
  | "exit"
  | "classroom"
  | "excellent"
  | "abnormal"
  | "empty";

export type CompletionFeedbackTopic = {
  subject: CompletionFeedbackSubject;
  lessonNumber: number;
  lessonName: string;
  knowledgePoint: string;
  rate: number;
  source: "exit" | "classroom";
  advice: string;
  matched: boolean;
};

export type CompletionFeedbackDetails = {
  subject: CompletionFeedbackSubject | "";
  availableSubjects: CompletionFeedbackSubject[];
  basis: CompletionFeedbackBasis;
  feedback: string;
  topics: CompletionFeedbackTopic[];
  unmatchedLessons: string[];
};

const STANDARD_LESSON_MINUTES = 120;
const DETAILED_COMPLETE_MINUTES = 100;
const DETAILED_STRONG_RATE = 0.85;
const DETAILED_GOOD_RATE = 0.6;
const SUBJECT_SCORE_EXIT_WEIGHT = 0.6;
const SUBJECT_SCORE_CLASSROOM_WEIGHT = 0.4;
const SUBJECT_WEAK_SCORE_RATE = 0.8;
const SUBJECT_WEAK_EXIT_RATE = 0.8;
const SUBJECT_WEAK_ATTENDANCE_RATE = 0.6;
const SUBJECT_ADVANTAGE_SCORE_RATE = 0.95;
const SUBJECT_ADVANTAGE_EXIT_RATE = 0.95;
const SUBJECT_ADVANTAGE_ATTENDANCE_RATE = 0.95;
const TEMPLATE_SUBJECT_LIMIT = 2;
const COMPLETION_TOPIC_LIMIT = 7;

type DetailCategory = "outstanding" | "good" | "weak" | "missing";

type DetailMetricItem = {
  row: LearningFeedbackRow;
  category: DetailCategory;
  rate: number | null;
};

type DetailGroups = Record<DetailCategory, DetailMetricItem[]>;

type DetailedAttendance = {
  completeRows: LearningFeedbackRow[];
  gapRows: LearningFeedbackRow[];
  unknownRows: LearningFeedbackRow[];
  isStrong: boolean;
  hasGap: boolean;
};

const COMPOUND_SURNAMES = [
  "欧阳",
  "上官",
  "司马",
  "诸葛",
  "东方",
  "皇甫",
  "尉迟",
  "公孙",
  "慕容",
  "令狐",
  "宇文",
  "长孙",
];

export function rowsForStudent(
  rows: LearningFeedbackRow[],
  studentKey: string,
  selection: LessonSelection,
) {
  return rows.filter(
    (row) =>
      row.studentKey === studentKey &&
      row.lessonNumber >= selection.start &&
      row.lessonNumber <= selection.end,
  );
}

export function adaptiveSelectionForStudent(
  rows: LearningFeedbackRow[],
  studentKey: string,
): LessonSelection | null {
  const lessonNumbers = rows
    .filter((row) => row.studentKey === studentKey && row.lessonNumber >= 1)
    .map((row) => row.lessonNumber);

  if (!lessonNumbers.length) return null;

  return {
    start: 1,
    end: Math.max(...lessonNumbers),
  };
}

export function analyzeStudentRows(
  rows: LearningFeedbackRow[],
  options: { lessonStart?: number } = {},
): StudentFeedbackAnalysis | null {
  if (!rows.length) return null;

  const orderedRows = [...rows].sort(
    (a, b) => a.lessonNumber - b.lessonNumber || a.sourceRow - b.sourceRow,
  );
  const first = orderedRows[0];
  const attendanceRates = orderedRows.map(attendanceRateForRow);
  const validAttendance = attendanceRates.filter(
    (rate): rate is number => rate !== null && Number.isFinite(rate),
  );
  const configured = orderedRows.filter((row) => row.exitConfigured);
  const completed = configured.filter(
    (row): row is LearningFeedbackRow & { exitAccuracy: number } =>
      row.exitCompleted && row.exitAccuracy !== null,
  );

  return {
    studentKey: first.studentKey,
    studentId: first.studentId,
    studentName: first.studentName,
    shortName: friendlyName(first.studentName),
    lessonStart:
      options.lessonStart ?? Math.min(...orderedRows.map((row) => row.lessonNumber)),
    lessonEnd: Math.max(...orderedRows.map((row) => row.lessonNumber)),
    rows: orderedRows,
    attendance: {
      total: orderedRows.length,
      excellent: validAttendance.filter((rate) => rate >= 0.85).length,
      fair: validAttendance.filter((rate) => rate >= 0.6 && rate < 0.85).length,
      poor: validAttendance.filter((rate) => rate < 0.6).length,
      unknown: attendanceRates.filter((rate) => rate === null).length,
      averageRate: average(validAttendance),
    },
    practice: {
      configured: configured.length,
      completed: completed.length,
      missing: configured.length - completed.length,
      excellent: completed.filter((row) => row.exitAccuracy >= 0.8).length,
      good: completed.filter(
        (row) => row.exitAccuracy >= 0.6 && row.exitAccuracy < 0.8,
      ).length,
      weak: completed.filter((row) => row.exitAccuracy < 0.6).length,
      averageRate: average(completed.map((row) => row.exitAccuracy)),
    },
    subjects: summarizeSubjects(orderedRows),
  };
}

export function createParentFeedback(
  analysis: StudentFeedbackAnalysis,
  modeOrVariant: ParentFeedbackMode | number = "template",
  variant = 0,
  options: {
    progressDay?: number;
    detailedAudience?: DetailedFeedbackAudience;
    completionSubject?: string;
  } = {},
) {
  if (typeof modeOrVariant === "number") {
    return createConciseParentFeedback(analysis, modeOrVariant);
  }
  if (modeOrVariant === "concise") {
    return createConciseParentFeedback(analysis, variant);
  }
  if (modeOrVariant === "progress") {
    return createProgressParentFeedback(analysis, options.progressDay);
  }
  if (modeOrVariant === "detailed") {
    return createDetailedParentFeedback(
      analysis,
      options.detailedAudience ?? "parent",
    );
  }
  if (modeOrVariant === "completion") {
    return createCompletionFeedbackDetails(
      analysis,
      options.completionSubject,
    ).feedback;
  }
  return createTemplateParentFeedback(analysis);
}

export function createTemplateParentFeedback(analysis: StudentFeedbackAnalysis) {
  const name = analysis.shortName;
  const {
    weakSubjects,
    advantageSubjects,
    weakRelative,
    advantageRelative,
  } = selectTemplateSubjects(analysis.subjects);
  const weakText = formatSubjectList(weakSubjects, "【暂无明显薄弱科目】");
  const advantageText = formatSubjectList(
    advantageSubjects,
    "【暂无明显优势科目】",
  );
  const reminderLine = buildTemplateReminderLine(analysis);
  const subjectLine = buildTemplateSubjectLine({
    name,
    weakSubjects,
    weakText,
    weakRelative,
    advantageSubjects,
    advantageText,
    advantageRelative,
  });

  return [
    `家长您好，结合${name}暑假上课、出门测情况跟您同步一份学情反馈：`,
    reminderLine,
    "",
    "已完成的学习数据来看：",
    subjectLine,
    "",
    "暑假衔接重在预习核心知识点，秋季课程难度会逐步加大，学习节奏变化快，千万不要中途断学，后期补起来压力会更大。秋季我们还会提供学情分析、错题复盘、日常答疑。孩子有任何疑问可以随时找我梳理。",
    "",
    "只要坚持跟进，成绩一定会稳步提升，咱们也多鼓励孩子，帮他建立学习信心！",
    "高一新阶段，我们陪伴孩子共同进步！",
  ]
    .filter((line) => line !== null && line !== undefined)
    .join("\n");
}

export function getTemplateSubjectJudgmentDetails(
  analysis: StudentFeedbackAnalysis,
): TemplateSubjectJudgmentDetail[] {
  const {
    weakSubjects,
    advantageSubjects,
    weakRelative,
    advantageRelative,
  } = selectTemplateSubjects(analysis.subjects);
  const weakNames = new Set(weakSubjects.map((subject) => subject.subject));
  const advantageNames = new Set(
    advantageSubjects.map((subject) => subject.subject),
  );

  return [...analysis.subjects]
    .sort((a, b) => {
      const rankA = templateJudgmentRank(a, advantageNames, weakNames);
      const rankB = templateJudgmentRank(b, advantageNames, weakNames);
      if (rankA !== rankB) return rankA - rankB;
      return compareSubjectScoreDesc(a, b);
    })
    .map((subject) => {
      const isAdvantage = advantageNames.has(subject.subject);
      const isWeak = weakNames.has(subject.subject);
      if (isAdvantage) {
        const label = advantageRelative ? "相对优势科目" : "优势科目";
        return {
          subject: subject.subject,
          label,
          reason: advantageRelative
            ? `没有科目完全达到优势标准，按综合分最高补充（综合分 ${formatDetailRate(subject.score)}）`
            : `出勤 ${formatDetailRate(subject.attendanceAverageRate)}、出门测 ${formatDetailRate(subject.exitAverageRate)}、综合分 ${formatDetailRate(subject.score)} 均 ≥ 95%`,
        };
      }
      if (isWeak) {
        const label = weakRelative ? "相对薄弱科目" : "薄弱科目";
        return {
          subject: subject.subject,
          label,
          reason: weakRelative
            ? `没有科目触发薄弱标准，按综合分最低补充（综合分 ${formatDetailRate(subject.score)}）`
            : formatWeakSubjectReasons(subject),
        };
      }
      return {
        subject: subject.subject,
        label: "中间科目",
        reason: `未达到优势标准，也未触发薄弱条件（综合分 ${formatDetailRate(subject.score)}）`,
      };
    });
}

export function createConciseParentFeedback(
  analysis: StudentFeedbackAnalysis,
  variant = 0,
) {
  const { shortName, attendance, practice } = analysis;
  const lessonLabel = describeLessons(analysis.lessonStart, analysis.lessonEnd);
  const seed = stableHash(
    `${analysis.studentKey}:${analysis.lessonStart}:${analysis.lessonEnd}:${attendance.poor}:${attendance.fair}:${practice.missing}:${practice.weak}:${variant}`,
  );

  const openings = [
    `${shortName}妈妈，跟您反馈一下${shortName}${lessonLabel}的学习完成情况。`,
    `${shortName}妈妈，这是${shortName}${lessonLabel}的课程完成情况，您看一下。`,
    `${shortName}妈妈，和您说一下${shortName}${lessonLabel}的学习情况。`,
    `${shortName}妈妈，${shortName}${lessonLabel}的学习记录我整理好了，跟您简单反馈一下。`,
  ];

  const attendanceSentence = buildAttendanceSentence(analysis, seed + variant);
  const practiceSentence = buildPracticeSentence(analysis, seed + variant * 3);
  const closingSentence = buildClosingSentence(analysis, seed + variant * 5);

  return [
    pick(openings, seed + variant),
    attendanceSentence,
    practiceSentence,
    closingSentence,
  ]
    .filter(Boolean)
    .join("");
}

export function createProgressParentFeedback(
  analysis: StudentFeedbackAnalysis,
  progressDay = 4,
) {
  const name = analysis.shortName;
  const day = Math.max(1, Math.round(progressDay));
  const courseLine =
    analysis.attendance.poor > 0
      ? "课程： 部分完成✔ 未看完的课程需及时补充哦"
      : "课程： 已完成✔";
  const exitLine =
    analysis.practice.missing > 0
      ? "出门测:有遗漏~❌ （需及时补充哦~）"
      : "出门测:已完成✔";
  const showTopStudentEncouragement =
    analysis.attendance.poor === 0 && analysis.practice.missing === 0;

  return [
    `${name}家长，咱们高一暑假课程已经进展到第${day}天！我特意关注了一下孩子的上课情况哈`,
    courseLine,
    exitLine,
    "",
    showTopStudentEncouragement
      ? "在众多同学中你已经脱颖而出了，未来继续保持，争取永不缺席！"
      : null,
    showTopStudentEncouragement ? "" : null,
    "相信通过这几天的课程能明显感受到高中课程之间的差距，咱们后面的课程难度会增加，更贴近未来的学习节奏，所以也一定不能掉以轻心哦！课后记得及时完成出门测，哪个板块没理解一定要及时问我，做到问题不过夜[加油]",
  ]
    .filter((line) => line !== null)
    .join("\n");
}

export function createDetailedParentFeedback(
  analysis: StudentFeedbackAnalysis,
  audience: DetailedFeedbackAudience = "parent",
) {
  const attendance = getDetailedAttendance(analysis);
  const classroom = getClassroomDetailGroups(analysis.rows);
  const practice = getPracticeDetailGroups(analysis.rows);
  const opening =
    audience === "student"
      ? "暑假课程已经上了一段时间，让我们一起看看，你这阶段的学习表现！"
      : "暑假课程已经上了一段时间，这边跟咱们统一反馈下孩子的学情情况：";

  return [
    opening,
    "",
    buildDetailedAttendanceSentence(attendance, audience),
    buildClassroomDetailSentence(classroom, audience),
    buildPracticeDetailSentence(practice, audience),
    "",
    buildDetailedSummarySentence({
      name: analysis.shortName,
      attendance,
      classroom,
      practice,
      audience,
    }),
  ].join("\n");
}

export function getCompletionFeedbackSubjects(
  analysis: StudentFeedbackAnalysis,
): CompletionFeedbackSubject[] {
  const found = new Set<CompletionFeedbackSubject>();
  analysis.rows.forEach((row) => {
    const subject = normalizeCompletionSubject(row.subject);
    if (subject) found.add(subject);
  });
  return COMPLETION_FEEDBACK_SUBJECTS.filter((subject) => found.has(subject));
}

export function createCompletionFeedbackDetails(
  analysis: StudentFeedbackAnalysis,
  requestedSubject?: string,
): CompletionFeedbackDetails {
  const availableSubjects = getCompletionFeedbackSubjects(analysis);
  const requested = normalizeCompletionSubject(requestedSubject);
  const subject =
    requested && availableSubjects.includes(requested)
      ? requested
      : availableSubjects[0] ?? "";

  if (!subject) {
    return {
      subject: "",
      availableSubjects,
      basis: "empty",
      feedback: "当前学生没有可生成完课反馈的科目。",
      topics: [],
      unmatchedLessons: [],
    };
  }

  const subjectRows = analysis.rows
    .filter((row) => normalizeCompletionSubject(row.subject) === subject)
    .sort((a, b) => a.lessonNumber - b.lessonNumber || a.sourceRow - b.sourceRow);
  const unmatchedLessons = collectCompletionUnmatchedLessons(subjectRows, subject);
  const configuredExitRows = subjectRows.filter((row) => row.exitConfigured);
  const completedExitRows = configuredExitRows.filter(
    (row): row is LearningFeedbackRow & { exitAccuracy: number } =>
      row.exitCompleted && row.exitAccuracy !== null,
  );

  if (configuredExitRows.length > 0 && completedExitRows.length === 0) {
    return {
      subject,
      availableSubjects,
      basis: "abnormal",
      feedback: "异常",
      topics: [],
      unmatchedLessons,
    };
  }

  const exitCandidates = completedExitRows
    .filter((row) => row.exitAccuracy < 1)
    .map((row) => ({
      row,
      rate: row.exitAccuracy,
      source: "exit" as const,
    }))
    .sort((a, b) => a.rate - b.rate || a.row.lessonNumber - b.row.lessonNumber);

  if (exitCandidates.length > 0) {
    const topics = buildCompletionTopics(subject, exitCandidates);
    return {
      subject,
      availableSubjects,
      basis: "exit",
      feedback: buildCompletionReviewFeedback(analysis, subject, topics, "exit"),
      topics,
      unmatchedLessons,
    };
  }

  const classroomCandidates = subjectRows
    .map((row) => ({
      row,
      rate: parseDisplayPercent(row.display.classAccuracy),
      source: "classroom" as const,
    }))
    .filter(
      (item): item is {
        row: LearningFeedbackRow;
        rate: number;
        source: "classroom";
      } => item.rate !== null && Number.isFinite(item.rate) && item.rate < 1,
    )
    .sort((a, b) => a.rate - b.rate || a.row.lessonNumber - b.row.lessonNumber);

  if (classroomCandidates.length > 0) {
    const topics = buildCompletionTopics(subject, classroomCandidates);
    return {
      subject,
      availableSubjects,
      basis: "classroom",
      feedback: buildCompletionReviewFeedback(analysis, subject, topics, "classroom"),
      topics,
      unmatchedLessons,
    };
  }

  return {
    subject,
    availableSubjects,
    basis: "excellent",
    feedback: buildCompletionExcellentFeedback(analysis, subject),
    topics: [],
    unmatchedLessons,
  };
}

export function describeLessons(start: number, end: number) {
  return start === end ? `第${formatLesson(start)}讲` : `第${formatLesson(start)}—${formatLesson(end)}讲`;
}

export function formatPercent(value: number | null) {
  if (value === null) return "暂无";
  const percent = Math.max(0, value) * 100;
  return `${percent >= 100 ? percent.toFixed(0) : percent.toFixed(1)}%`;
}

export function friendlyName(name: string) {
  const clean = name.trim();
  if ([...clean].length <= 2) return clean;
  const compound = COMPOUND_SURNAMES.find((surname) => clean.startsWith(surname));
  if (compound) return clean.slice(compound.length) || clean;
  return clean.slice(1);
}

function normalizeCompletionSubject(
  value: string | undefined,
): CompletionFeedbackSubject | null {
  const subject = (value ?? "").trim();
  return COMPLETION_FEEDBACK_SUBJECTS.includes(
    subject as CompletionFeedbackSubject,
  )
    ? (subject as CompletionFeedbackSubject)
    : null;
}

function buildCompletionTopics(
  subject: CompletionFeedbackSubject,
  items: Array<{
    row: LearningFeedbackRow;
    rate: number;
    source: "exit" | "classroom";
  }>,
) {
  const topics: CompletionFeedbackTopic[] = [];
  const seen = new Set<string>();

  items.forEach((item) => {
    const info = getCompletionKnowledgeInfo(subject, item.row.lessonName);
    const key = normalizeKnowledgeKey(info.knowledgePoint);
    if (seen.has(key)) return;
    seen.add(key);
    topics.push({
      subject,
      lessonNumber: item.row.lessonNumber,
      lessonName: item.row.lessonName,
      knowledgePoint: info.knowledgePoint,
      rate: item.rate,
      source: item.source,
      advice: info.advice,
      matched: info.matched,
    });
  });

  return topics.slice(0, COMPLETION_TOPIC_LIMIT);
}

function buildCompletionReviewFeedback(
  analysis: StudentFeedbackAnalysis,
  subject: CompletionFeedbackSubject,
  topics: CompletionFeedbackTopic[],
  basis: Extract<CompletionFeedbackBasis, "exit" | "classroom">,
) {
  const name = analysis.shortName;
  const topicLines = topics.map(formatCompletionTopicLine);
  const lowExitLessonLine =
    basis === "exit" ? buildLowExitLessonLine(topics) : "";
  const opening =
    basis === "exit"
      ? [
          `${name}家长您好，这份是单独给孩子整理的${subject}出门测错题合集。`,
          "每道题对应知识点课程回放都有讲解，咱记得让孩子把错题完整演算一下哈，做完拍照发我批改",
        ]
      : [
          `${name}家长您好，这份是单独给孩子整理的${subject}课堂易错知识点合集。`,
          "这些内容在对应课程回放里都有讲解，咱记得让孩子把相关题目重新梳理一下哈，做完也可以拍照发我看。",
        ];

  return [
    ...opening,
    "",
    "从作业和上课情况看，孩子需要重点复习的内容主要有：",
    ...topicLines,
    ...(lowExitLessonLine ? ["", lowExitLessonLine] : []),
    "",
    buildCompletionAdviceParagraph(
      topics,
      analysis.studentKey,
      subject,
      stableHash(
        `${analysis.studentKey}:${subject}:${topics
          .map((topic) => topic.knowledgePoint)
          .join("|")}`,
      ),
    ),
    "",
    COMPLETION_REVIEW_CLOSING,
  ].join("\n");
}

function formatCompletionTopicLine(topic: CompletionFeedbackTopic) {
  return `第${formatLesson(topic.lessonNumber)}讲 ${topic.knowledgePoint}`;
}

function buildLowExitLessonLine(topics: CompletionFeedbackTopic[]) {
  const lowLessonNumbers = Array.from(
    new Set(
      topics
        .filter((topic) => topic.source === "exit" && topic.rate < 0.7)
        .map((topic) => topic.lessonNumber),
    ),
  ).sort((a, b) => a - b);

  if (lowLessonNumbers.length === 0) return "";
  const lessonLabel =
    lowLessonNumbers.length === 1
      ? `第${formatLesson(lowLessonNumbers[0])}讲`
      : `第${lowLessonNumbers.map(formatLesson).join("、")}讲`;
  return `${lessonLabel}的错题量较大，开学前这段时间，老师建议全部从头开始看一遍哈`;
}

function buildCompletionExcellentFeedback(
  analysis: StudentFeedbackAnalysis,
  subject: CompletionFeedbackSubject,
) {
  const name = analysis.shortName;
  return [
    `${name}家长您好，孩子这段时间${subject}课程的学习情况跟您总结一下：`,
    "",
    `从作业和上课情况看，孩子这一科完成质量很高，出门测和课堂参与都保持得比较稳，说明课堂内容吸收和课后巩固都跟得上。`,
    "",
    COMPLETION_SUBJECT_EXCELLENT_CLOSINGS[subject],
  ].join("\n");
}

function buildCompletionAdviceParagraph(
  topics: CompletionFeedbackTopic[],
  studentKey: string,
  subject: CompletionFeedbackSubject,
  seed: number,
) {
  const shown = topics.slice(0, 2);
  const lead = pickCompletionAdviceLead(studentKey, subject);
  const firstBridge = pick(
    [
      "具体来说，先看“{topic}”这块",
      "拿“{topic}”来说",
      "比如“{topic}”这块，不能只记一个结论",
      "第一块可以先抓“{topic}”",
      "“{topic}”这块建议先处理",
      "我会优先让孩子回看“{topic}”这块",
      "这里可以先从“{topic}”入手",
      "“{topic}”这一块别跳过去",
    ],
    seed + 5,
  );
  const secondBridge = pick(
    [
      "另外，“{topic}”也建议带着看一下",
      "然后是“{topic}”这块，也别只看错题答案",
      "还有“{topic}”，这块容易在条件判断上出小问题",
      "第二块可以顺手把“{topic}”也处理一下",
      "再看“{topic}”这块",
      "“{topic}”也要稍微补一下",
      "如果时间够，可以把“{topic}”一起过掉",
      "还有一个点是“{topic}”，这块别拖太久",
    ],
    seed + 7,
  );
  const closing = pick(
    [
      "这几处不用一次性补得特别猛，但要真的补到位；回看、订正、再练两道同类题，效果会更稳。",
      "麻烦您也帮忙提醒一下，别让孩子只说“我懂了”，最好能让他把关键步骤再写一遍。",
      "这块如果趁热处理掉，后面再学新内容时会轻松不少，孩子自己也会更有底。",
      "先别贪多，把这几块补顺了就很好，后面再往前推进会踏实很多。",
      "整体不用慌，问题都比较具体，按这个顺序一点点补，是能看见效果的。",
      "这几块先收一下尾，后面同类题再遇到，就不容易反复掉进同一个坑里了。",
      "我这边后续也会继续看孩子的作业反馈，您这边帮忙提醒他别把订正停在表面就行。",
      "说白了，就是把“听懂”往“做对”再推一步，这一步做好了，后面会省不少力气。",
    ],
    seed + 11,
  );

  if (shown.length === 0) {
    return `${lead}${closing}`;
  }
  if (shown.length === 1) {
    const [topic] = shown;
    return `${lead}${formatTopicBridge(firstBridge, topic)}，${finishSentence(topic.advice)}${closing}`;
  }
  const [first, second] = shown;
  return `${lead}${formatTopicBridge(firstBridge, first)}，${finishSentence(first.advice)}${formatTopicBridge(secondBridge, second)}，${finishSentence(second.advice)}${closing}`;
}

const COMPLETION_ADVICE_LEADS = [
  "这几块我建议稍微认真盯一下，不是说孩子完全不会，而是从数据看，做题时容易在细节和步骤上丢分。",
  "这部分不用急着往后赶，先把课上讲过的方法找回来，比盲目多刷几道题更管用。",
  "这几处可以先做一次小复盘，不用大动干戈，但错因和对应方法要弄清楚。",
  "这几块属于“课堂上可能听懂了，但一到题里就容易卡住”的内容，建议趁现在还没隔太久，赶紧回头补一下。",
  "这里不需要太紧张，但也别轻轻放过。先把对应课程片段回看一遍，再看错题具体卡在哪一步，会更有效。",
  "这几处后面还会继续用到，所以现在补一下很划算；不要等新内容上来以后，旧问题又一起冒出来。",
  "我建议孩子这两天专门抽一点时间过这几块，先求弄明白，不用一上来就追求做很多题。",
  "从这次反馈看，问题不是不能补，关键是别停在“我看懂了答案”这一步，要把错题重新落到纸面上。",
] as const;

function pickCompletionAdviceLead(
  studentKey: string,
  subject: CompletionFeedbackSubject,
) {
  const subjectIndex = COMPLETION_FEEDBACK_SUBJECTS.indexOf(subject);
  const offset = stableHash(studentKey) % COMPLETION_ADVICE_LEADS.length;
  const index =
    (offset + Math.max(subjectIndex, 0)) % COMPLETION_ADVICE_LEADS.length;
  return COMPLETION_ADVICE_LEADS[index];
}

function formatTopicBridge(template: string, topic: CompletionFeedbackTopic) {
  return template.replace("{topic}", topic.knowledgePoint);
}

function trimSentenceEnd(value: string) {
  return value.trim().replace(/[。！？；;.!?]+$/u, "");
}

function finishSentence(value: string) {
  const trimmed = value.trim();
  return /[。！？.!?]$/u.test(trimmed) ? trimmed : `${trimmed}。`;
}

function collectCompletionUnmatchedLessons(
  rows: LearningFeedbackRow[],
  subject: CompletionFeedbackSubject,
) {
  const unmatched: string[] = [];
  const seen = new Set<string>();
  rows.forEach((row) => {
    const info = getCompletionKnowledgeInfo(subject, row.lessonName);
    if (info.matched) return;
    const lessonName = row.lessonName.trim();
    if (!lessonName || seen.has(lessonName)) return;
    seen.add(lessonName);
    unmatched.push(lessonName);
  });
  return unmatched;
}

function getCompletionKnowledgeInfo(
  subject: CompletionFeedbackSubject,
  lessonName: string,
) {
  const normalizedLesson = normalizeKnowledgeKey(lessonName);
  const rule = COMPLETION_KNOWLEDGE_RULES.find(
    (item) =>
      item.subject === subject &&
      item.keywords.every((keyword) =>
        normalizedLesson.includes(normalizeKnowledgeKey(keyword)),
      ),
  );
  if (rule) {
    return {
      knowledgePoint: rule.knowledgePoint,
      advice: rule.advice,
      matched: true,
    };
  }

  const knowledgePoint = extractKnowledgePoint(lessonName);
  return {
    knowledgePoint,
    advice: COMPLETION_FALLBACK_ADVICE[subject](knowledgePoint),
    matched: false,
  };
}

export function simplifyLearningKnowledgePoint(
  subject: string,
  lessonName: string,
) {
  if (COMPLETION_FEEDBACK_SUBJECTS.includes(subject as CompletionFeedbackSubject)) {
    return getCompletionKnowledgeInfo(
      subject as CompletionFeedbackSubject,
      lessonName,
    ).knowledgePoint;
  }
  return extractKnowledgePoint(lessonName);
}

function extractKnowledgePoint(lessonName: string) {
  const withoutSupplement = lessonName.trim().replace(/^补\s*/, "");
  const withoutNumber = withoutSupplement.replace(/^\d+\s*/, "").trim();
  const withoutModule = withoutNumber.replace(/^【[^】]+】\s*/, "").trim();
  const withoutNumericSuffix = withoutModule
    .replace(/[（(]\s*\d+\s*[）)]/g, "")
    .replace(/\s+/g, "");
  const cleanup = withoutNumericSuffix
    .replace(/^(初识|认识|学习|用|从)/, "")
    .replace(/的分析$/, "")
    .replace(/重新认识/, "")
    .replace(/搞定/, "")
    .trim();
  return cleanup || withoutModule || lessonName.trim() || "对应知识点";
}

function normalizeKnowledgeKey(value: string) {
  return value
    .trim()
    .replace(/^补\s*/, "")
    .replace(/\s+/g, "")
    .replace(/[【】（）()，、。；：:·\-—]/g, "")
    .toLowerCase();
}

type CompletionKnowledgeRule = {
  subject: CompletionFeedbackSubject;
  keywords: string[];
  knowledgePoint: string;
  advice: string;
};

const COMPLETION_KNOWLEDGE_RULES: CompletionKnowledgeRule[] = [
  {
    subject: "化学",
    keywords: ["钠", "氯气"],
    knowledgePoint: "钠与氯气的性质",
    advice:
      "这块别只背方程式，最好把实验现象、反应条件和方程式放到一张小表里，孩子再遇到题就不会只凭印象选。",
  },
  {
    subject: "化学",
    keywords: ["酸碱盐"],
    knowledgePoint: "离子反应与酸碱盐",
    advice:
      "先让孩子把酸、碱、盐在水里到底拆成哪些离子写出来，再看题目中真正反应的是谁，这样离子反应会清楚很多。",
  },
  {
    subject: "化学",
    keywords: ["离子方程式"],
    knowledgePoint: "离子方程式书写",
    advice:
      "这块按固定流程练最稳：先写完整方程式，再拆强电解质、删旁观离子，最后一定回头查原子和电荷守恒。",
  },
  {
    subject: "化学",
    keywords: ["化合价"],
    knowledgePoint: "化合价与氧化还原判断",
    advice:
      "先把常见元素化合价过熟，做题时不要急着判断，先标升降，再看谁失电子、谁得电子，思路会稳很多。",
  },
  {
    subject: "化学",
    keywords: ["氧化还原", "配平"],
    knowledgePoint: "氧化还原反应配平",
    advice:
      "这类题容易乱，建议孩子先别硬凑系数，先找化合价变化和电子得失，再回到方程式里慢慢配。",
  },
  {
    subject: "化学",
    keywords: ["物质的量", "质量", "体积"],
    knowledgePoint: "物质的量与质量、体积关系",
    advice:
      "可以把 n、m、M、Vm 几个量做成换算小卡片，题目一来先问自己“已知什么、要求什么”，别上来就套公式。",
  },
  {
    subject: "化学",
    keywords: ["物质的量"],
    knowledgePoint: "物质的量",
    advice:
      "这块其实是化学计算的中转站，建议孩子遇到粒子数、质量、气体体积时都先想一想能不能转成 n。",
  },
  {
    subject: "数学",
    keywords: ["集合", "体系"],
    knowledgePoint: "集合基础体系",
    advice:
      "先把元素、集合表示和常见符号重新过一遍，做题前把“研究对象是谁、范围到哪里”圈出来，很多小错能避免。",
  },
  {
    subject: "数学",
    keywords: ["集合", "关系", "运算"],
    knowledgePoint: "集合关系与运算",
    advice:
      "这块建议多用数轴或韦恩图，不要在脑子里硬想；尤其端点、空集、子集条件，要让孩子每次都单独检查。",
  },
  {
    subject: "数学",
    keywords: ["二次函数", "一元二次"],
    knowledgePoint: "二次函数与一元二次问题",
    advice:
      "先把图像画出来，开口、顶点、判别式和根的范围一起看，孩子就不容易在分类讨论时漏情况。",
  },
  {
    subject: "数学",
    keywords: ["基本不等式"],
    knowledgePoint: "基本不等式",
    advice:
      "这块一定要盯住使用条件，特别是“一正二定三相等”；条件没凑出来时，先别急着套公式。",
  },
  {
    subject: "数学",
    keywords: ["逻辑用语"],
    knowledgePoint: "常用逻辑用语",
    advice:
      "可以让孩子用具体例子反推充分、必要和充要，光背定义容易混，拿例子一验证就清楚很多。",
  },
  {
    subject: "数学",
    keywords: ["函数", "概念"],
    knowledgePoint: "函数概念",
    advice:
      "回到定义看对应关系，先写清定义域和值域，再做运算；这块一开始稳住，后面函数题会轻松不少。",
  },
  {
    subject: "数学",
    keywords: ["解析式", "值域"],
    knowledgePoint: "函数解析式与值域",
    advice:
      "先把定义域守住，再考虑换元、配方或图像法，孩子做这类题时最怕步骤会了但范围忘了。",
  },
  {
    subject: "数学",
    keywords: ["单调性"],
    knowledgePoint: "函数单调性",
    advice:
      "定义法和图像法都要过一遍，尤其提醒孩子区间不能随便合并，证明题的关键步骤要老老实实写出来。",
  },
  {
    subject: "数学",
    keywords: ["奇偶性"],
    knowledgePoint: "函数奇偶性",
    advice:
      "第一步先查定义域是否关于原点对称，这一步别省；再比较 f(-x) 和 f(x)，正确率会稳定很多。",
  },
  {
    subject: "数学",
    keywords: ["函数", "图象"],
    knowledgePoint: "函数图象",
    advice:
      "把平移、翻折、对称、伸缩分开整理，做题时先判断先后顺序，别凭眼熟直接画。",
  },
  {
    subject: "数学",
    keywords: ["幂函数"],
    knowledgePoint: "幂函数",
    advice:
      "把几个典型指数的图像放在一起看，定义域、值域、单调区间和过定点都标出来，记忆会更牢。",
  },
  {
    subject: "数学",
    keywords: ["指数函数"],
    knowledgePoint: "指数函数",
    advice:
      "先按底数大于 1 和 0 到 1 分两类看图像，单调性和值域跟着图像走，比死记结论更稳。",
  },
  {
    subject: "英语",
    keywords: ["长难句"],
    knowledgePoint: "长难句翻译",
    advice:
      "先让孩子别急着翻译整句，找到谓语和主干后，再一层层处理从句和修饰语，句子会顺很多。",
  },
  {
    subject: "英语",
    keywords: ["阅读理解"],
    knowledgePoint: "阅读理解解题方法",
    advice:
      "阅读题不要靠感觉选，先回原文定位，再看题型和上下文证据，孩子能说出依据才算做扎实。",
  },
  {
    subject: "英语",
    keywords: ["定语从句"],
    knowledgePoint: "定语从句",
    advice:
      "先圈先行词，再看关系词在从句里缺什么成分，这两步稳住，定语从句就不会乱选。",
  },
  {
    subject: "英语",
    keywords: ["语法填空"],
    knowledgePoint: "语法填空必考点",
    advice:
      "可以把错题按谓语、非谓语、从句、词性转换分门别类，孩子每次错在哪里要写清楚。",
  },
  {
    subject: "英语",
    keywords: ["七选五"],
    knowledgePoint: "七选五解题",
    advice:
      "先看段落结构和逻辑词，再找代词指代、上下文复现，别一上来只盯某个单词。",
  },
  {
    subject: "英语",
    keywords: ["完形填空"],
    knowledgePoint: "完形填空",
    advice:
      "先通读抓故事或语境，再回到上下文看词义和搭配，最后整体读一遍，很多不顺的选项能自己发现。",
  },
  {
    subject: "英语",
    keywords: ["从句类型"],
    knowledgePoint: "从句类型识别",
    advice:
      "把名词性从句、定语从句、状语从句放在一起比较，先判断句子缺不缺成分，再选连接词。",
  },
  {
    subject: "英语",
    keywords: ["应用文"],
    knowledgePoint: "应用文写作",
    advice:
      "平时可以积累几句好用的开头、衔接和收尾，但更重要的是审题，写之前先确认对象、目的和语气。",
  },
  {
    subject: "英语",
    keywords: ["后续写"],
    knowledgePoint: "读后续写",
    advice:
      "先把人物关系、矛盾和情绪变化理清楚，再写动作和心理描写，别为了精彩把情节写飞。",
  },
  {
    subject: "英语",
    keywords: ["谓语", "时态"],
    knowledgePoint: "谓语时态语态",
    advice:
      "先问动作发生在什么时候、主语和动作是什么关系，再检查主谓一致，别完全靠语感碰答案。",
  },
  {
    subject: "英语",
    keywords: ["听力", "词汇"],
    knowledgePoint: "听力与词汇方法",
    advice:
      "把高频场景词和同义替换攒起来，听前先预测可能问什么，听后把没听出来的词单独补上。",
  },
  {
    subject: "物理",
    keywords: ["初识运动学"],
    knowledgePoint: "运动学基础概念",
    advice:
      "先把位移、路程、速度、加速度这些量分清楚，别急着代公式；概念一混，后面的题就容易连环错。",
  },
  {
    subject: "物理",
    keywords: ["x-t"],
    knowledgePoint: "速度与 x-t 图像",
    advice:
      "看图时先盯斜率、截距和运动方向，把图像翻译成一句物理过程，题目就清楚很多。",
  },
  {
    subject: "物理",
    keywords: ["v-t"],
    knowledgePoint: "加速度与 v-t 图像",
    advice:
      "这类图先看斜率和面积分别代表什么，再列式；孩子如果能先说出物理含义，计算就不会乱。",
  },
  {
    subject: "物理",
    keywords: ["运动学公式"],
    knowledgePoint: "运动学公式",
    advice:
      "先判断是不是匀变速、已知量有哪些，再选公式；必要时画一个小过程图，漏条件的问题会少很多。",
  },
  {
    subject: "物理",
    keywords: ["自由落体"],
    knowledgePoint: "自由落体",
    advice:
      "先标清初速度、加速度方向和位移方向，再按匀变速来处理，别把正负号随手带过去。",
  },
  {
    subject: "物理",
    keywords: ["重力", "弹力"],
    knowledgePoint: "重力与弹力",
    advice:
      "从研究对象开始画受力图，弹力有没有、方向怎么来，都要让孩子说清楚，再进入计算。",
  },
  {
    subject: "物理",
    keywords: ["摩擦力"],
    knowledgePoint: "摩擦力",
    advice:
      "先判断相对运动或趋势，再定摩擦力方向；这块最怕凭直觉，最好让孩子每次都写判断依据。",
  },
  {
    subject: "物理",
    keywords: ["合成", "分解"],
    knowledgePoint: "力的合成与分解",
    advice:
      "先选好分解方向，再把力拆进去，不要看到斜面就机械套；最后回头看看合力方向是否符合实际。",
  },
  {
    subject: "物理",
    keywords: ["实验"],
    knowledgePoint: "运动学与力学实验",
    advice:
      "把实验目的、读数、数据处理和误差来源串起来复盘，尤其图像法的斜率和截距要弄明白。",
  },
  {
    subject: "物理",
    keywords: ["共点力平衡"],
    knowledgePoint: "共点力平衡",
    advice:
      "受力图要先画规范，再决定正交分解还是合成法，方程不难，难的是前面对象和方向别选错。",
  },
  {
    subject: "物理",
    keywords: ["牛顿定律"],
    knowledgePoint: "牛顿定律",
    advice:
      "按“对象—受力—方向—方程”一步步来，尤其加速度方向和正方向要统一，别中途换标准。",
  },
  {
    subject: "生物",
    keywords: ["细胞", "多样性"],
    knowledgePoint: "细胞的多样性和统一性",
    advice:
      "可以做一张原核、真核、病毒的对比表，结构差异别只背名字，要顺带想它们功能上有什么不同。",
  },
  {
    subject: "生物",
    keywords: ["蛋白质", "合成"],
    knowledgePoint: "蛋白质的合成与分泌",
    advice:
      "按核糖体、内质网、高尔基体、囊泡运输画一遍流程，孩子能讲出每一步作用，就算真的理解了。",
  },
  {
    subject: "生物",
    keywords: ["细胞器"],
    knowledgePoint: "细胞器结构与功能",
    advice:
      "把每种细胞器的结构、功能和常见考法对应起来，别只记名称，题目通常考的是“它为什么能做这件事”。",
  },
  {
    subject: "生物",
    keywords: ["光合作用"],
    knowledgePoint: "光合作用相关实验",
    advice:
      "实验题要先看变量和对照组，再解释现象、写结论，孩子做题时可以把题干条件一条条对应上。",
  },
  {
    subject: "生物",
    keywords: ["生长到死亡"],
    knowledgePoint: "细胞生命历程",
    advice:
      "把增殖、分化、衰老、凋亡放到同一条生命历程里比较，哪些是正常过程、哪些概念容易混，要单独标出来。",
  },
  {
    subject: "生物",
    keywords: ["孟德尔"],
    knowledgePoint: "孟德尔杂交实验",
    advice:
      "先分清性状、等位基因和配子比例，再画遗传图解推，不要直接背比例，换个条件就容易乱。",
  },
  {
    subject: "生物",
    keywords: ["体系搭建"],
    knowledgePoint: "高中生物体系搭建",
    advice:
      "先搭一个细胞、代谢、遗传、稳态和生态的大框架，孩子再往里面补细节，记忆会更有抓手。",
  },
  {
    subject: "政治",
    keywords: ["社会再生产"],
    knowledgePoint: "社会再生产",
    advice:
      "把生产、分配、交换、消费画成一个循环图，再配一个生活例子，孩子会比干背概念理解得快。",
  },
  {
    subject: "政治",
    keywords: ["社会形态"],
    knowledgePoint: "社会形态的更替",
    advice:
      "从生产力和生产关系这条主线去整理，不用死记每个阶段，先把变化的根本原因讲清楚。",
  },
  {
    subject: "政治",
    keywords: ["科学社会主义"],
    knowledgePoint: "科学社会主义的形成与发展",
    advice:
      "按背景、理论来源、诞生标志、发展脉络排一条线，关键词记住后，再练材料里怎么套用。",
  },
  {
    subject: "历史",
    keywords: ["早期政治制度"],
    knowledgePoint: "早期政治制度",
    advice:
      "把分封制、宗法制放到时间轴上比较，重点看它们为什么出现、解决了什么问题、后来有什么影响。",
  },
  {
    subject: "历史",
    keywords: ["秦汉政治制度"],
    knowledgePoint: "秦汉政治制度",
    advice:
      "围绕皇帝制度、郡县制和中央集权梳理，孩子要能说清它们怎么把权力收回中央。",
  },
  {
    subject: "历史",
    keywords: ["选择题", "常规"],
    knowledgePoint: "历史选择题常规技巧",
    advice:
      "选择题先审材料和时间，再排除干扰项；让孩子说出选项错在哪里，比单纯对答案有用。",
  },
  {
    subject: "历史",
    keywords: ["隋唐政治制度"],
    knowledgePoint: "隋唐政治制度",
    advice:
      "把三省六部制、科举制和当时的治理需要联系起来看，理解制度为什么会走向成熟。",
  },
  {
    subject: "历史",
    keywords: ["宋元政治制度"],
    knowledgePoint: "宋元政治制度",
    advice:
      "抓住中央和地方关系的变化，对比宋代加强中央集权和元代行省制度，别只背制度名称。",
  },
  {
    subject: "历史",
    keywords: ["明清政治制度"],
    knowledgePoint: "明清政治制度",
    advice:
      "围绕君主专制强化来串，顺手和前代制度做纵向比较，孩子会更容易答出变化和影响。",
  },
  {
    subject: "历史",
    keywords: ["选择题", "特殊"],
    knowledgePoint: "历史选择题特殊技巧",
    advice:
      "因果、程度、逆向、组合题要分开练，做题先圈限定词，别被选项里看起来正确的半句话带跑。",
  },
  {
    subject: "语文",
    keywords: ["小说主旨"],
    knowledgePoint: "小说主旨理解",
    advice:
      "读小说别只复述情节，要看人物为什么这样选、情节为什么这样转，结尾往往藏着主旨。",
  },
  {
    subject: "语文",
    keywords: ["人物作用"],
    knowledgePoint: "小说人物作用",
    advice:
      "可以从人物对情节、主旨、环境和其他人物的作用去分点想，答题时一定贴回文本。",
  },
  {
    subject: "语文",
    keywords: ["小说三要素"],
    knowledgePoint: "小说三要素",
    advice:
      "人物、情节、环境不要拆开背，最好让孩子用一篇文本把三者和主题串起来讲一遍。",
  },
  {
    subject: "语文",
    keywords: ["人物塑造"],
    knowledgePoint: "人物塑造手法",
    advice:
      "把正面描写、侧面描写、细节描写分清楚，答题时别只写手法，还要补一句效果。",
  },
  {
    subject: "语文",
    keywords: ["主旨优化人物"],
    knowledgePoint: "记叙文主旨与人物优化",
    advice:
      "先确定文章想表达什么，再看人物事件和细节够不够支撑主旨，别为了写满堆材料。",
  },
  {
    subject: "语文",
    keywords: ["命题人意图"],
    knowledgePoint: "作文审题立意",
    advice:
      "审题时先圈关键词、限制条件和命题人的倾向，再立意，别看完材料就急着下笔。",
  },
  {
    subject: "语文",
    keywords: ["文言文", "考查方式"],
    knowledgePoint: "文言文考查方式",
    advice:
      "先把实词、虚词、句式和内容理解这些考法分清楚，再拿短篇文言练整体阅读，别零散背。",
  },
  {
    subject: "语文",
    keywords: ["四类主旨"],
    knowledgePoint: "文本主旨判定",
    advice:
      "把几类主旨和对应答题词整理出来，读文本时重点看反复出现的意象、情绪和转折。",
  },
  {
    subject: "语文",
    keywords: ["论点构建"],
    knowledgePoint: "议论文论点构建",
    advice:
      "先练中心论点和分论点的关系，再看材料能不能支撑观点，文章有层次才容易拿稳分。",
  },
  {
    subject: "语文",
    keywords: ["断句"],
    knowledgePoint: "文言文断句",
    advice:
      "断句先读懂大意，再找主谓宾、虚词标志和句意停顿，别凭语感一刀切。",
  },
  {
    subject: "语文",
    keywords: ["翻译"],
    knowledgePoint: "文言文翻译",
    advice:
      "翻译要慢一点，关键词落实、省略补出来、语序调顺，这几步做好比追求句子漂亮更重要。",
  },
];

const COMPLETION_FALLBACK_ADVICE: Record<
  CompletionFeedbackSubject,
  (knowledgePoint: string) => string
> = {
  语文: (knowledgePoint) =>
    `可以围绕“${knowledgePoint}”对应题型重新整理答题思路，尤其让孩子把原文依据找出来，别只记一个万能结论。`,
  数学: (knowledgePoint) =>
    `先把“${knowledgePoint}”的定义、适用条件和典型题型放到一起复盘，概念补顺了，再做两三道同类题巩固步骤。`,
  英语: (knowledgePoint) =>
    `可以针对“${knowledgePoint}”整理一下常见题型和错因，复习时词汇、句法、解题步骤一起过，别只看答案翻译。`,
  物理: (knowledgePoint) =>
    `这类内容先别急着算，围绕“${knowledgePoint}”画过程图或受力图，再回到公式条件，模型感会慢慢起来。`,
  化学: (knowledgePoint) =>
    `可以把“${knowledgePoint}”涉及的概念、方程式和典型题放在一起整理，再拿错题检验一下是不是真的会迁移。`,
  生物: (knowledgePoint) =>
    `把“${knowledgePoint}”放回知识框架里看，结构、功能、过程和判断依据一起整理，孩子记起来会更有逻辑。`,
  政治: (knowledgePoint) =>
    `先把“${knowledgePoint}”的核心概念和材料关键词对应起来，再练怎么用课本语言表达，别只会口头理解。`,
  历史: (knowledgePoint) =>
    `可以把“${knowledgePoint}”放到时间轴和历史阶段里看，背景、过程、影响一起串，材料题会更好判断。`,
};

const COMPLETION_REVIEW_CLOSING = [
  "注意不要只改答案哦，把推导过程也写出来，发给我检查！从现在开始养成整理错题的好习惯",
  "对于出错很多的课次可以看下回放的讲解，有不懂随时找我～",
  "",
  "然后咱们21天打卡马上开始，重点训练孩子的数学计算能力，和英语的听力能力，一定要让孩子参与进来哈，咱记得关注消息",
].join("\n");

const COMPLETION_SUBJECT_CLOSINGS: Record<CompletionFeedbackSubject, string> = {
  语文:
    "语文进入高中后更看重文本细读、逻辑表达和答题规范。后续建议孩子每次订正时把“原文依据—答题角度—规范表述”连起来整理，阅读和写作会更容易形成稳定得分点。",
  数学:
    "高中数学会越来越重视概念理解、运算准确和思维链条。后续建议孩子把错题按知识点归类，重新写出关键步骤，再用同类型题检验是否真正掌握。",
  英语:
    "高中英语的提升离不开词汇、句法和题型方法的长期积累。后续建议孩子坚持背词、拆句和复盘错题，尤其把阅读中的定位依据和语法题的判断理由写清楚。",
  物理:
    "高中物理更强调模型意识和过程分析。后续建议孩子做题时先画图、再列条件、最后代公式，把概念和题目情境真正对应起来，解题会稳很多。",
  化学:
    "化学前期知识点比较碎，但高考很重视基础概念、实验现象和方程式的准确迁移。后续建议孩子每次课后把错题对应到具体知识点，先补概念，再做同类型题巩固。",
  生物:
    "生物看似记忆多，真正拉开差距的是结构化理解和信息提取。后续建议孩子把错题回到知识框架里定位，弄清概念边界和题干证据，记忆会更牢。",
  政治:
    "政治学习要把课本概念和材料分析结合起来。后续建议孩子整理关键词、核心观点和材料表达方式，答题时做到观点明确、逻辑清楚、语言规范。",
  历史:
    "历史进入高中后更重视时空定位、材料解释和因果分析。后续建议孩子用时间轴串联知识点，错题复盘时写清背景、变化和影响，选择题判断会更稳。",
};

const COMPLETION_SUBJECT_EXCELLENT_CLOSINGS: Record<
  CompletionFeedbackSubject,
  string
> = {
  语文:
    "这一科后续可以继续往“稳定高分表达”上走：阅读题保持文本依据意识，作文注意观点深度和素材质量。高中语文不是只靠感觉，能把审题、结构和表达都稳住，后面优势会更明显。",
  数学:
    "这一科目前基础节奏很好，后续可以在函数、不等式和综合题中继续提高思维深度。建议孩子保持规范步骤和错题复盘，遇到难题先拆条件、建关系，优势会更容易延续到秋季。",
  英语:
    "这一科目前完成质量不错，后续建议继续扩大词汇量，同时保持长难句拆分、阅读定位和写作表达的训练。高中英语越往后越考积累和稳定性，现在的好状态很值得继续保持。",
  物理:
    "这一科目前适应得比较顺，后续可以把重点放在模型迁移上：做题先还原物理过程，再选公式和方向。高中物理难度会上升，保持画图和受力分析习惯，会很有帮助。",
  化学:
    "这一科目前基础吸收比较扎实，后续可以继续关注实验现象、离子反应、氧化还原和物质的量之间的联系。化学后面很考知识迁移，只要保持整理和复盘，容易形成稳定优势。",
  生物:
    "这一科目前学习效果比较稳，后续建议继续搭建知识框架，把细胞结构、代谢、遗传等模块联系起来看。高中生物高分不只是背诵，更看重概念边界和信息提取能力。",
  政治:
    "这一科目前跟得不错，后续建议继续把课本概念和现实材料结合起来，训练用规范术语表达观点。政治学习越早形成逻辑框架，后面主观题和材料分析会更从容。",
  历史:
    "这一科目前掌握情况比较好，后续建议继续用时间轴梳理朝代脉络，把制度变化、原因和影响联系起来。高中历史很看重材料解释能力，保持这类复盘习惯会很加分。",
};

function buildTemplateReminderLine(analysis: StudentFeedbackAnalysis) {
  const missingExitRows = analysis.rows.filter(
    (row) => row.exitConfigured && !row.exitCompleted,
  );
  const unwatchedRows = analysis.rows.filter((row) => {
    const rate = attendanceRateForRow(row);
    return rate !== null && rate < 0.6;
  });
  const exitText = formatMissingExitItems(missingExitRows);
  const courseText = formatUnwatchedCourseItems(unwatchedRows);

  if (exitText && courseText) {
    return `现有${courseText}还没有看完整，建议及时补完回放；${exitText}出门测未完成，也麻烦督促孩子尽快补齐`;
  }
  if (courseText) {
    return `现有${courseText}还没有看完整，建议及时补完回放`;
  }
  if (exitText) {
    return `现有${exitText}出门测未完成，麻烦督促孩子尽快补齐`;
  }
  return null;
}

function buildTemplateSubjectLine({
  name,
  weakSubjects,
  weakText,
  weakRelative,
  advantageSubjects,
  advantageText,
  advantageRelative,
}: {
  name: string;
  weakSubjects: SubjectPerformanceSummary[];
  weakText: string;
  weakRelative: boolean;
  advantageSubjects: SubjectPerformanceSummary[];
  advantageText: string;
  advantageRelative: boolean;
}) {
  const weakPart = weakSubjects.length
    ? weakRelative
      ? `${name}目前相对需要关注的科目为${weakText}，建议后续多结合错题和回放巩固`
      : `${name}目前薄弱科目为${weakText}，建议及时回看巩固`
    : `${name}目前暂未看到特别薄弱的科目，继续保持听课和练习节奏`;
  const advantagePart = advantageSubjects.length
    ? advantageRelative
      ? `相对优势科目为${advantageText}，后续可以先稳住这些基础较好的部分`
      : `优势科目为${advantageText}，秋季我们继续稳住优势，把它打造成提分强项`
    : "优势科目还需要通过后续数据继续观察，秋季先把各科基础节奏稳住";
  return `${weakPart}；${advantagePart}`;
}

function formatMissingExitItems(rows: LearningFeedbackRow[]) {
  return uniqueRowLabels(rows, (row) => {
    const subject = row.subject.trim() || "课程";
    return `${subject}第${formatLesson(row.lessonNumber)}讲`;
  }).join("、");
}

function formatUnwatchedCourseItems(rows: LearningFeedbackRow[]) {
  return uniqueRowLabels(rows, (row) => {
    const subject = row.subject.trim();
    return subject
      ? `第${formatLesson(row.lessonNumber)}讲${subject}课程`
      : `第${formatLesson(row.lessonNumber)}讲课程`;
  }).join("、");
}

function uniqueRowLabels(
  rows: LearningFeedbackRow[],
  format: (row: LearningFeedbackRow) => string,
) {
  const seen = new Set<string>();
  const labels: string[] = [];
  rows.forEach((row) => {
    const label = format(row);
    if (seen.has(label)) return;
    seen.add(label);
    labels.push(label);
  });
  return labels;
}

function getDetailedAttendance(analysis: StudentFeedbackAnalysis): DetailedAttendance {
  const completeRows: LearningFeedbackRow[] = [];
  const gapRows: LearningFeedbackRow[] = [];
  const unknownRows: LearningFeedbackRow[] = [];

  analysis.rows.forEach((row) => {
    if (row.completedMinutes === null || !Number.isFinite(row.completedMinutes)) {
      unknownRows.push(row);
      return;
    }
    if (row.completedMinutes >= DETAILED_COMPLETE_MINUTES) {
      completeRows.push(row);
    } else {
      gapRows.push(row);
    }
  });

  const hasGap = gapRows.length > 0 || unknownRows.length > 0;
  return {
    completeRows,
    gapRows,
    unknownRows,
    isStrong: completeRows.length > 0 && !hasGap,
    hasGap,
  };
}

function buildDetailedAttendanceSentence(
  attendance: DetailedAttendance,
  audience: DetailedFeedbackAudience,
) {
  if (attendance.isStrong) {
    return audience === "student"
      ? "📚 出勤表现：这阶段所有课次完课时长都超过 100 分钟，课程跟进很完整，上课状态也比较稳定。"
      : "📚 出勤表现：本阶段所有课次完课时长均超过 100 分钟，课程学习比较完整，听课状态也比较稳定。";
  }

  if (attendance.completeRows.length > 0) {
    const gapText = formatPlainCourseList(
      [...attendance.gapRows, ...attendance.unknownRows],
      2,
    );
    return audience === "student"
      ? `📚 出勤表现：有些课程完成得不错，完课时长达到了 100 分钟以上；不过${gapText}课程还需要补充观看，建议你找时间把对应回放补齐，避免后面衔接吃力。`
      : `📚 出勤表现：部分课程的上课完成情况还是不错的，完课时长达到了 100 分钟以上；不过${gapText}课程还需要补充观看，后续辛苦您提醒孩子找时间把对应回放补齐，避免知识点衔接不上。`;
  }

  return audience === "student"
    ? "📚 出勤表现：这阶段多节课程还需要补充观看，课程学习还不够完整。建议你尽快安排时间补看回放，把前面的基础内容补齐。"
    : "📚 出勤表现：本阶段多节课程还需要补充观看，说明课程学习还不够完整，后续辛苦您提醒孩子尽快补看回放，把前面的基础内容补齐。";
}

function getClassroomDetailGroups(rows: LearningFeedbackRow[]): DetailGroups {
  const groups = createEmptyDetailGroups();

  rows.forEach((row) => {
    const rate = parseDisplayPercent(row.display.classAccuracy);
    const category = rate === null ? "missing" : categoryForRate(rate);
    groups[category].push({ row, category, rate });
  });

  return groups;
}

function getPracticeDetailGroups(rows: LearningFeedbackRow[]): DetailGroups {
  const groups = createEmptyDetailGroups();

  rows.forEach((row) => {
    if (!row.exitConfigured) return;
    if (!row.exitCompleted || row.exitAccuracy === null) {
      groups.missing.push({ row, category: "missing", rate: null });
      return;
    }
    const category = categoryForRate(row.exitAccuracy);
    groups[category].push({ row, category, rate: row.exitAccuracy });
  });

  return groups;
}

function createEmptyDetailGroups(): DetailGroups {
  return {
    outstanding: [],
    good: [],
    weak: [],
    missing: [],
  };
}

function categoryForRate(rate: number): Exclude<DetailCategory, "missing"> {
  if (rate >= DETAILED_STRONG_RATE) return "outstanding";
  if (rate >= DETAILED_GOOD_RATE) return "good";
  return "weak";
}

function buildClassroomDetailSentence(
  groups: DetailGroups,
  audience: DetailedFeedbackAudience,
) {
  const categories = presentCategories(groups);
  if (!categories.length) {
    return audience === "student"
      ? "💡 课堂参与：本阶段暂时没有课堂答题数据，后续可以边回看课程边补充互动题，方便看清自己的掌握情况。"
      : "💡 课堂参与：本阶段暂时没有课堂答题数据，后续可以结合课程回放和练习情况继续观察。";
  }
  if (categories.length === 1) {
    return buildSingleClassroomSentence(groups, categories[0], audience);
  }

  const [best, need] =
    categories.length > 2 ? selectExtremeCategories(groups) : categories;
  return buildMixedClassroomSentence(
    groups,
    best,
    need,
    categories.length > 2,
    audience,
  );
}

function buildPracticeDetailSentence(
  groups: DetailGroups,
  audience: DetailedFeedbackAudience,
) {
  const categories = presentCategories(groups);
  if (!categories.length) {
    return audience === "student"
      ? "📝 课后练习：本阶段暂未设置出门测，课后可以先把课堂重点和错题整理好，后续练习再继续观察。"
      : "📝 课后练习：本阶段暂未设置出门测，课后练习情况可以结合课堂内容和后续练习继续观察。";
  }
  if (categories.length === 1) {
    return buildSinglePracticeSentence(groups, categories[0], audience);
  }

  const [best, need] =
    categories.length > 2 ? selectExtremeCategories(groups) : categories;
  return buildMixedPracticeSentence(
    groups,
    best,
    need,
    categories.length > 2,
    audience,
  );
}

function presentCategories(groups: DetailGroups) {
  return (["outstanding", "good", "weak", "missing"] as DetailCategory[]).filter(
    (category) => groups[category].length > 0,
  );
}

function selectExtremeCategories(groups: DetailGroups): [DetailCategory, DetailCategory] {
  const best =
    (["outstanding", "good", "weak", "missing"] as DetailCategory[]).find(
      (category) => groups[category].length > 0,
    ) ?? "missing";
  const need =
    (["missing", "weak", "good", "outstanding"] as DetailCategory[]).find(
      (category) => groups[category].length > 0 && category !== best,
    ) ?? best;
  return [best, need];
}

function buildSingleClassroomSentence(
  groups: DetailGroups,
  category: DetailCategory,
  audience: DetailedFeedbackAudience,
) {
  if (category === "outstanding") {
    const examples = formatRateCourseList(groups.outstanding, 2);
    return audience === "student"
      ? `💡 课堂参与：从答题数据看，整体表现比较突出，${examples}正确率较高，说明这些内容吸收得比较扎实。`
      : `💡 课堂参与：从课堂答题看，本阶段整体表现比较突出，${examples}正确率较高，说明相关内容吸收得比较扎实。`;
  }
  if (category === "good") {
    const examples = formatRateCourseList(groups.good, 2);
    return audience === "student"
      ? `💡 课堂参与：从答题数据看，整体表现良好，${examples}基础内容有在吸收，后续继续结合错题巩固会更稳。`
      : `💡 课堂参与：从课堂答题看，本阶段整体表现良好，${examples}基础内容有在吸收，后续可以继续结合错题巩固。`;
  }
  if (category === "weak") {
    const examples = formatRateCourseList(groups.weak, 2);
    return audience === "student"
      ? `💡 课堂参与：课堂答题正确率还有提升空间，${examples}相对偏低，建议你结合回放重点梳理错题，把薄弱内容补起来。`
      : `💡 课堂参与：课堂答题正确率还有提升空间，${examples}相对偏低，建议您提醒孩子结合回放重点梳理错题、强化薄弱内容。`;
  }
  const examples = formatPlainCourseList(
    groups.missing.map((item) => item.row),
    2,
  );
  return audience === "student"
    ? `💡 课堂参与：部分课次暂时没有课堂答题记录，比如${examples}，回看课程时可以同步补做互动题，方便看清自己的掌握情况。`
    : `💡 课堂参与：部分课次暂时没有课堂答题记录，比如${examples}，建议您提醒孩子回看课程时同步补做互动题，方便我们判断知识点掌握情况。`;
}

function buildMixedClassroomSentence(
  groups: DetailGroups,
  best: DetailCategory,
  need: DetailCategory,
  compressed: boolean,
  audience: DetailedFeedbackAudience,
) {
  if (best === "outstanding" && need === "good") {
    const examples = formatRateCourseList(groups.outstanding, 2);
    return audience === "student"
      ? `💡 课堂参与：课堂答题整体表现不错，${examples}表现突出，其余部分课次也保持在良好水平，说明课堂内容吸收比较稳定。`
      : `💡 课堂参与：课堂答题整体表现不错，${examples}表现突出，其余部分课次也保持在良好水平，说明课堂内容吸收比较稳定。`;
  }
  if (best === "outstanding" && need === "weak") {
    const strongText = formatRateCourseList(groups.outstanding, 1);
    const weakText = formatRateCourseList(groups.weak, 2);
    return audience === "student"
      ? `💡 课堂参与：课堂答题有亮点，也有需要巩固的地方。${strongText}表现突出，说明这部分内容吸收得比较扎实；不过${weakText}正确率偏低，建议结合回放重点梳理错题。`
      : `💡 课堂参与：课堂答题有亮点也有需要巩固的地方，${strongText}表现突出，说明这部分内容吸收得比较扎实；不过${weakText}正确率偏低，建议您提醒孩子结合回放重点梳理错题。`;
  }
  if (best === "outstanding" && need === "missing") {
    const strongText = formatRateCourseList(groups.outstanding, 2);
    const missingText = formatPlainCourseList(
      groups.missing.map((item) => item.row),
      2,
    );
    return audience === "student"
      ? `💡 课堂参与：课堂答题有亮点，也有需要补充的地方。${strongText}表现突出，说明相关内容吸收得比较扎实；另外${missingText}暂时没有课堂答题记录，回看课程时记得同步补做互动题。`
      : `💡 课堂参与：课堂答题有亮点，也有需要补充的地方。${strongText}表现突出，说明相关内容吸收得比较扎实；另外${missingText}暂时没有课堂答题记录，建议您提醒孩子回看课程时同步补做互动题。`;
  }
  if (best === "good" && need === "weak") {
    const goodText = formatRateCourseList(groups.good, compressed ? 2 : 1);
    const weakText = formatRateCourseList(groups.weak, 2);
    return audience === "student"
      ? `💡 课堂参与：课堂答题有一定基础，但也有需要巩固的课次。${goodText}表现良好，说明基础内容有在吸收；不过${weakText}正确率偏低，建议结合回放和错题再巩固一下。`
      : `💡 课堂参与：课堂答题有一定基础，但也有需要巩固的课次。${goodText}表现良好，说明基础内容有在吸收；不过${weakText}正确率偏低，建议您提醒孩子结合回放和错题再巩固一下。`;
  }
  if (best === "good" && need === "missing") {
    const goodText = formatRateCourseList(groups.good, 2);
    const missingText = formatPlainCourseList(
      groups.missing.map((item) => item.row),
      2,
    );
    return audience === "student"
      ? `💡 课堂参与：已完成的课堂答题中，${goodText}表现良好，说明基础内容有在吸收；另外${missingText}暂时没有课堂答题记录，回看课程时记得同步补做互动题。`
      : `💡 课堂参与：已完成的课堂答题中，${goodText}表现良好，说明基础内容有在吸收；另外${missingText}暂时没有课堂答题记录，建议您提醒孩子回看课程时同步补做互动题。`;
  }
  const weakText = formatRateCourseList(groups.weak, 2);
  const missingText = formatPlainCourseList(
    groups.missing.map((item) => item.row),
    2,
  );
  return audience === "student"
    ? `💡 课堂参与：课堂答题和完成情况都需要再补一补，${weakText}正确率偏低，说明相关知识点还不够稳；另外${missingText}暂时没有课堂答题记录，回看课程时记得同步补做互动题。`
    : `💡 课堂参与：课堂答题和完成情况都需要再补一补，${weakText}正确率偏低，说明相关知识点还不够稳；另外${missingText}暂时没有课堂答题记录，建议您提醒孩子回看课程时同步补做互动题。`;
}

function buildSinglePracticeSentence(
  groups: DetailGroups,
  category: DetailCategory,
  audience: DetailedFeedbackAudience,
) {
  if (category === "outstanding") {
    const examples = formatRateCourseList(groups.outstanding, 2);
    return audience === "student"
      ? `📝 课后练习：课后出门测完成度高，${examples}正确率很亮眼，基础知识点掌握扎实，继续保持这个节奏！`
      : `📝 课后练习：本阶段课后出门测整体完成情况较好，${examples}正确率较高，基础知识点掌握比较稳。`;
  }
  if (category === "good") {
    const examples = formatRateCourseList(groups.good, 2);
    return audience === "student"
      ? `📝 课后练习：课后出门测完成得比较稳，${examples}表现良好，基础内容是跟上的；错题这两天再过一遍，巩固效果会更扎实。`
      : `📝 课后练习：已完成的出门测整体表现良好，${examples}说明孩子对基础内容有一定掌握，后续可以通过错题订正继续提升。`;
  }
  if (category === "weak") {
    const examples = formatRateCourseList(groups.weak, 2);
    return audience === "student"
      ? `📝 课后练习：课后出门测还得再加把劲，${examples}相对偏低，建议这两天把错题订正到位，课后巩固很重要，别让问题堆起来。`
      : `📝 课后练习：部分出门测正确率还有提升空间，${examples}相对偏低，说明课后巩固还需要加强，建议您提醒孩子及时订正错题。`;
  }
  const examples = formatPlainCourseList(
    groups.missing.map((item) => item.row),
    2,
  );
  return audience === "student"
    ? `📝 课后练习：目前还有部分出门测没完成，比如${examples}，批评哦！这两天及时补上来，补完跟我打卡，别影响学习效果和进度。`
    : `📝 课后练习：目前还有部分出门测没有完成，比如${examples}，烦请您提醒孩子及时补做，方便我们完整掌握学习情况。`;
}

function buildMixedPracticeSentence(
  groups: DetailGroups,
  best: DetailCategory,
  need: DetailCategory,
  compressed: boolean,
  audience: DetailedFeedbackAudience,
) {
  if (best === "outstanding" && need === "good") {
    const examples = formatRateCourseList(groups.outstanding, 2);
    return audience === "student"
      ? `📝 课后练习：课后出门测完成度高，${examples}正确率很亮眼，其余已完成练习也保持在良好水平，基础巩固做得不错，继续保持！`
      : `📝 课后练习：本阶段课后出门测整体完成情况不错，${examples}正确率较高，其余部分已完成练习也保持在良好水平，说明课后巩固比较稳定。`;
  }
  if (best === "outstanding" && need === "weak") {
    const strongText = formatRateCourseList(groups.outstanding, 1);
    const weakText = formatRateCourseList(groups.weak, 2);
    return audience === "student"
      ? `📝 课后练习：课后出门测有亮点，也有需要补强的地方。${strongText}表现突出，基础掌握挺稳；不过${weakText}正确率偏低，这两天把错题订正到位，别让薄弱点拖进度。`
      : `📝 课后练习：课后出门测有亮点也有需要巩固的地方，${strongText}表现突出，基础知识点掌握比较稳；不过${weakText}正确率偏低，建议您提醒孩子及时订正错题，把薄弱点补上。`;
  }
  if (best === "outstanding" && need === "missing") {
    const strongText = formatRateCourseList(groups.outstanding, 2);
    const missingText = formatPlainCourseList(
      groups.missing.map((item) => item.row),
      2,
    );
    return audience === "student"
      ? `📝 课后练习：课后出门测完成度高，${strongText}表现突出，基础知识点掌握扎实；不过目前${missingText}出门测尚未完成！！批评哦！这两天及时补上来，跟我打卡，课后巩固很重要，及时跟上，不要影响学习效果和进度。`
      : `📝 课后练习：课后练习有亮点，也有需要及时补齐的地方。${strongText}表现突出，基础知识点掌握比较稳；目前${missingText}出门测尚未完成，烦请您提醒孩子及时补做。`;
  }
  if (best === "good" && need === "weak") {
    const goodText = formatRateCourseList(groups.good, compressed ? 2 : 1);
    const weakText = formatRateCourseList(groups.weak, 2);
    return audience === "student"
      ? `📝 课后练习：出门测有一定基础，${goodText}表现良好；不过${weakText}还需要加强，错题这两天认真订正一遍，巩固好再往后走。`
      : `📝 课后练习：出门测有一定基础，但也有需要加强的部分。${goodText}表现良好，说明有一定掌握；不过${weakText}还需要加强，建议您提醒孩子及时订正错题。`;
  }
  if (best === "good" && need === "missing") {
    const goodText = formatRateCourseList(groups.good, 2);
    const missingText = formatPlainCourseList(
      groups.missing.map((item) => item.row),
      2,
    );
    return audience === "student"
      ? `📝 课后练习：已完成的出门测里，${goodText}表现良好，基础内容是跟上的；不过目前${missingText}出门测尚未完成！！批评哦！这两天及时补上来，补完跟我打卡。`
      : `📝 课后练习：已完成的出门测中，${goodText}表现良好，说明基础内容有一定掌握；目前${missingText}出门测尚未完成，烦请您提醒孩子及时补做。`;
  }
  const weakText = formatRateCourseList(groups.weak, 2);
  const missingText = formatPlainCourseList(
    groups.missing.map((item) => item.row),
    2,
  );
  return audience === "student"
    ? `📝 课后练习：课后练习这块要抓紧补强，${weakText}正确率偏低；另外${missingText}出门测尚未完成，批评哦！这两天先补齐，再把错题订正好，课后巩固不能掉队。`
    : `📝 课后练习：课后练习还需要继续补强，${weakText}正确率偏低，说明课后巩固还需要加强；另外${missingText}出门测尚未完成，烦请您提醒孩子及时补做。`;
}

function buildDetailedSummarySentence({
  name,
  attendance,
  classroom,
  practice,
  audience,
}: {
  name: string;
  attendance: DetailedAttendance;
  classroom: DetailGroups;
  practice: DetailGroups;
  audience: DetailedFeedbackAudience;
}) {
  const classroomHasMissing = classroom.missing.length > 0;
  const practiceHasMissing = practice.missing.length > 0;
  const classroomHasBright = hasBrightDetail(classroom);
  const practiceHasBright = hasBrightDetail(practice);
  const classroomComplete =
    totalDetailItems(classroom) > 0 && !classroomHasMissing;
  const practiceComplete = totalDetailItems(practice) > 0 && !practiceHasMissing;
  const allThreeHaveGaps =
    attendance.hasGap && classroomHasMissing && practiceHasMissing;

  if (audience === "student") {
    return buildDetailedStudentSummarySentence({
      attendance,
      classroomHasMissing,
      practiceHasMissing,
      classroomHasBright,
      practiceHasBright,
      classroomComplete,
      practiceComplete,
      allThreeHaveGaps,
    });
  }

  if (attendance.isStrong) {
    return `✨ 学习总结：${name}这阶段上课完成情况比较稳定，说明孩子愿意投入时间学习。后续继续保持这个节奏，再把课堂错题和出门测及时整理，学习效果会更稳。`;
  }
  if (practiceHasBright && !practiceHasMissing) {
    return `✨ 学习总结：${name}课后练习完成得比较稳定，说明孩子有一定的巩固意识。后续继续保持及时练习和订正的习惯，学习基础会更扎实。`;
  }
  if (classroomHasBright && !classroomHasMissing) {
    return `✨ 学习总结：${name}这阶段课堂答题表现比较积极，部分课次正确率也不错，说明课堂内容有在认真吸收。后续继续保持课堂互动和错题整理，整体表现会更稳定。`;
  }
  if (allThreeHaveGaps && (classroomHasBright || practiceHasBright)) {
    return `✨ 学习总结：${name}这阶段能看到部分课次已经有不错的完成和吸收，但出勤、课堂参与和课后练习都还有需要补齐的地方。建议接下来先把未完成课程和练习补上，再结合错题做订正，学习节奏会更完整。`;
  }
  if (
    attendance.hasGap &&
    classroomComplete &&
    practiceComplete &&
    !classroomHasBright &&
    !practiceHasBright
  ) {
    return `✨ 学习总结：${name}这阶段部分课程还需要补充观看，课堂答题和课后练习的正确率也有提升空间。建议接下来先把课程内容补完整，再结合错题订正梳理薄弱知识点，学习效果会更扎实。`;
  }
  return "✨ 学习总结：目前这阶段的学习节奏需要尽快拉起来，建议先从补齐课程和出门测开始，再针对低分课次做错题订正。只要后续能稳定跟上，状态是可以慢慢调整起来的。";
}

function buildDetailedStudentSummarySentence({
  attendance,
  classroomHasMissing,
  practiceHasMissing,
  classroomHasBright,
  practiceHasBright,
  classroomComplete,
  practiceComplete,
  allThreeHaveGaps,
}: {
  attendance: DetailedAttendance;
  classroomHasMissing: boolean;
  practiceHasMissing: boolean;
  classroomHasBright: boolean;
  practiceHasBright: boolean;
  classroomComplete: boolean;
  practiceComplete: boolean;
  allThreeHaveGaps: boolean;
}) {
  if (attendance.isStrong) {
    return "✨ 学习总结：你这段时间整体学习状态积极，全勤表现值得肯定。期待你在后续学习中继续保持专注，把课堂错题和出门测及时整理好，稳步提升成绩💪";
  }
  if (practiceHasBright && !practiceHasMissing) {
    return "✨ 学习总结：课后练习这一块完成得比较稳定，能看出你有主动巩固的意识。后续继续保持及时练习和订正的习惯，学习基础会更扎实💪";
  }
  if (classroomHasBright && !classroomHasMissing) {
    return "✨ 学习总结：课堂参与能看到不少亮点，说明上课时有在认真吸收。后续继续保持课堂互动和错题整理，整体表现会更稳定💪";
  }
  if (allThreeHaveGaps && (classroomHasBright || practiceHasBright)) {
    return "✨ 学习总结：这段学习里能看到一些不错的完成和吸收，但出勤、课堂参与和课后练习都还有需要补齐的地方。先把缺口补上，再结合错题做订正，学习节奏会慢慢顺起来💪";
  }
  if (
    attendance.hasGap &&
    classroomComplete &&
    practiceComplete &&
    !classroomHasBright &&
    !practiceHasBright
  ) {
    return "✨ 学习总结：有些课程还需要补充观看，课堂答题和课后练习的正确率也有提升空间。先把课程内容补完整，再认真订正错题，薄弱点会一点点补起来💪";
  }
  return "✨ 学习总结：这阶段的学习节奏需要尽快拉起来。先从补齐课程和出门测开始，再针对低分课次做错题订正。只要后面愿意稳定跟上，状态一定能慢慢调整起来💪";
}

function hasBrightDetail(groups: DetailGroups) {
  return groups.outstanding.length > 0 || groups.good.length > 0;
}

function totalDetailItems(groups: DetailGroups) {
  return (
    groups.outstanding.length +
    groups.good.length +
    groups.weak.length +
    groups.missing.length
  );
}

function formatRateCourseList(items: DetailMetricItem[], limit: number) {
  return formatLimitedList(
    items,
    limit,
    (item) => `${courseLabel(item.row)}（正确率 ${formatDetailRate(item.rate)}）`,
  );
}

function formatPlainCourseList(rows: LearningFeedbackRow[], limit: number) {
  return formatLimitedList(rows, limit, courseLabel);
}

function formatLimitedList<T>(
  items: T[],
  limit: number,
  format: (item: T) => string,
) {
  const labels: string[] = [];
  const seen = new Set<string>();
  items.forEach((item) => {
    const label = format(item);
    if (seen.has(label)) return;
    seen.add(label);
    labels.push(label);
  });
  const shown = labels.slice(0, limit);
  return `${shown.join("、")}${labels.length > limit ? "等" : ""}`;
}

function courseLabel(row: LearningFeedbackRow) {
  const subject = row.subject.trim();
  const lesson = `第 ${formatLesson(row.lessonNumber)} 讲`;
  return subject ? `${subject}${lesson}` : lesson;
}

function formatDetailRate(rate: number | null) {
  if (rate === null) return "暂无";
  const percent = Math.max(0, rate) * 100;
  const rounded = Number(percent.toFixed(2));
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : String(rounded)}%`;
}

function parseDisplayPercent(value: string | undefined) {
  const raw = (value ?? "").trim();
  if (!raw || raw === "-" || raw === "—" || raw === "暂无") return null;
  const numeric = Number(raw.replace(/%/g, "").replace(/,/g, ""));
  if (!Number.isFinite(numeric)) return null;
  return numeric > 1 ? numeric / 100 : numeric;
}

function buildAttendanceSentence(analysis: StudentFeedbackAnalysis, seed: number) {
  const { attendance } = analysis;
  if (attendance.excellent > 0 && attendance.fair === 0 && attendance.poor === 0) {
    return pick(
      [
        "这几节课的出勤情况很好，直播和回放的学习时长都比较扎实。",
        "从记录来看，课程基本都认真跟下来了，出勤这一块做得不错。",
        "这段时间上课跟得比较稳，整体学习时长也很充足。",
        "课程出勤保持得很好，能看出学习安排执行得比较到位。",
      ],
      seed,
    );
  }
  if (attendance.poor > 0) {
    return pick(
      [
        `整体课程有在跟进，不过有${attendance.poor}节课的有效学习时长偏少，建议找时间把对应回放补上。`,
        `目前有${attendance.poor}节课还没有看完整，可以结合课程记录把缺的内容补齐，避免知识点断层。`,
        `大部分课程都有学习记录，但其中${attendance.poor}节课跟得不够完整，近期安排一次回放会比较合适。`,
        `出勤方面还有${attendance.poor}节课需要留意，建议把没跟完整的部分及时回看。`,
      ],
      seed,
    );
  }
  if (attendance.fair > 0) {
    return pick(
      [
        "整体出勤比较稳定，个别课程的有效学习时长还可以再补足一些。",
        "课程基本都有跟进，少数内容如果能再回看一下，衔接会更完整。",
        "出勤情况总体不错，不过个别课程还没有完全跟足，建议抽空补一下回放。",
        "大部分课程跟得比较及时，个别学习时长稍短的部分可以再回顾一下。",
      ],
      seed,
    );
  }
  return "这部分出勤数据暂时不完整，后续可以再留意一下实际学习时长。";
}

function buildPracticeSentence(analysis: StudentFeedbackAnalysis, seed: number) {
  const { practice } = analysis;
  if (practice.configured === 0) {
    return pick(
      [
        "所选课次没有设置出门测，这部分不需要另外补交。",
        "这几节课暂时没有安排出门测，课后按课堂内容做好整理即可。",
        "对应课程没有设置出门测，课后把课堂重点简单回顾一下就好。",
      ],
      seed,
    );
  }
  if (practice.missing === practice.configured) {
    return pick(
      [
        `这${practice.configured}次出门测目前还没有看到提交记录，辛苦您提醒孩子抽时间补上。`,
        `有出门测的课程暂时都还未提交，辛苦您也和孩子说一下，尽快完成后再看看薄弱点。`,
        `目前出门测还没有完成记录，可以提醒孩子分次补齐，不要把课后巩固落下。`,
      ],
      seed,
    );
  }
  if (practice.missing > 0 && practice.weak > 0) {
    return pick(
      [
        `出门测还有${practice.missing}次未提交，已完成的部分也有知识点掌握不牢，建议补齐后结合错题回看课堂内容。`,
        `目前有${practice.missing}次出门测需要补交，已交部分的正确率也有提升空间，可以从错题对应的知识点开始回顾。`,
        `课后练习还有${practice.missing}次没有完成，已经提交的题目中也暴露出一些薄弱点，建议补做和订正一起推进。`,
      ],
      seed,
    );
  }
  if (practice.missing > 0) {
    return pick(
      [
        `已提交的出门测完成得不错，不过还有${practice.missing}次没有提交，辛苦您也提醒孩子抽时间补上。`,
        `课后练习已完成的部分情况不错，目前还差${practice.missing}次出门测，及时补齐就可以。`,
        `已经提交的出门测掌握得比较好，还有${practice.missing}次尚未完成，辛苦您帮忙提醒一下。`,
        `出门测大部分落实得不错，剩下${practice.missing}次还需要收尾，建议近期补上。`,
      ],
      seed,
    );
  }
  if (practice.weak > 0) {
    return pick(
      [
        `出门测都按时提交了，不过有${practice.weak}次正确率偏低，建议结合错题回看相应知识点。`,
        `课后练习都完成了，其中${practice.weak}次掌握得不够理想，可以把错因和课堂思路重新梳理一遍。`,
        `出门测提交得很及时，但有${practice.weak}次反映出知识点还不够牢，建议先把对应错题真正弄懂。`,
      ],
      seed,
    );
  }
  if (practice.good > 0) {
    return pick(
      [
        "出门测都已完成，整体情况不错；把做错的题再过一遍，课上的方法就能巩固得更牢。",
        "课后练习提交得比较及时，正确率也比较稳定，可以继续结合错题查漏补缺。",
        "出门测完成情况良好，个别题目再做一次针对性订正，知识点会掌握得更清楚。",
      ],
      seed,
    );
  }
  return pick(
    [
      "出门测都按时提交了，整体正确率也比较理想，课后落实做得不错。",
      "课后练习完成得很及时，正确率保持得也很好，说明课堂内容吸收得比较扎实。",
      "出门测这一块完成得很好，提交和正确率都比较稳定。",
      "几次出门测都认真完成了，整体掌握情况让人放心。",
    ],
    seed,
  );
}

function buildClosingSentence(analysis: StudentFeedbackAnalysis, seed: number) {
  const { attendance, practice } = analysis;
  if (attendance.poor > 0 && (practice.missing > 0 || practice.weak > 0)) {
    return pick(
      [
        "一项一项补到位就好，稳住节奏继续往前走。",
        "这几天把缺的内容有序收尾，后续课程就能顺畅衔接。",
        "先把眼前的薄弱处处理好，接下来的学习会踏实很多。",
      ],
      seed,
    );
  }
  if (attendance.poor > 0 || attendance.fair > 0) {
    return pick(
      [
        "把需要回看的部分及时补上，后面的课程衔接起来会轻松不少。",
        "补足学习时长、跟住课堂节奏，接下来会从容很多。",
        "近期把回放安排好，后续按正常节奏推进就可以。",
      ],
      seed,
    );
  }
  if (practice.missing > 0) {
    return pick(
      [
        "把剩下的出门测及时收尾，学习节奏就不会被打断。",
        "趁知识点还清楚把练习补齐，这一阶段就能收得比较完整。",
        "按计划补完即可，继续保持认真落实的状态。",
      ],
      seed,
    );
  }
  if (practice.weak > 0 || practice.good > 0) {
    return pick(
      [
        "这次把错题真正弄懂，后面遇到同类问题会从容很多。",
        "保持订正和复盘的习惯，学习效果会慢慢体现出来。",
        "把每次错因梳理清楚，接下来的训练会更有方向。",
      ],
      seed,
    );
  }
  return pick(
    [
      "保持住现在的节奏，接下来的学习也会比较顺。",
      "照这个状态稳步推进，后续课程继续认真跟好就行。",
      "这份认真继续保持，后面的学习按计划往前走。",
      "课堂和练习都落实得不错，继续保持这份稳定。",
    ],
    seed,
  );
}

function formatLesson(value: number) {
  return Number.isInteger(value) ? String(value) : String(value);
}

function average(values: number[]) {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function attendanceRateForRow(row: LearningFeedbackRow) {
  if (row.completedMinutes === null || row.completedMinutes < 0) return null;
  return row.completedMinutes / STANDARD_LESSON_MINUTES;
}

function summarizeSubjects(rows: LearningFeedbackRow[]) {
  const buckets = new Map<
    string,
    {
      subject: string;
      rows: LearningFeedbackRow[];
      attendanceRates: number[];
      classroomRates: number[];
      exitRates: number[];
      configured: number;
      completed: number;
    }
  >();

  rows.forEach((row) => {
    const subject = row.subject.trim() || "未标注科目";
    const bucket =
      buckets.get(subject) ??
      {
        subject,
        rows: [],
        attendanceRates: [],
        classroomRates: [],
        exitRates: [],
        configured: 0,
        completed: 0,
      };
    bucket.rows.push(row);

    const attendanceRate = attendanceRateForRow(row);
    if (attendanceRate !== null && Number.isFinite(attendanceRate)) {
      bucket.attendanceRates.push(attendanceRate);
    }
    const classroomRate = parseDisplayPercent(row.display.classAccuracy);
    if (classroomRate !== null && Number.isFinite(classroomRate)) {
      bucket.classroomRates.push(classroomRate);
    }
    if (row.exitConfigured) {
      bucket.configured += 1;
      if (row.exitCompleted && row.exitAccuracy !== null) {
        bucket.completed += 1;
        bucket.exitRates.push(row.exitAccuracy);
      }
    }
    buckets.set(subject, bucket);
  });

  return [...buckets.values()]
    .map<SubjectPerformanceSummary>((bucket) => {
      const attendanceAverageRate = average(bucket.attendanceRates);
      const classroomAverageRate = average(bucket.classroomRates);
      const exitAverageRate = average(bucket.exitRates);
      const completionRate = bucket.configured
        ? bucket.completed / bucket.configured
        : null;
      return {
        subject: bucket.subject,
        rowCount: bucket.rows.length,
        configured: bucket.configured,
        completed: bucket.completed,
        missing: bucket.configured - bucket.completed,
        attendanceAverageRate,
        classroomAverageRate,
        exitAverageRate,
        completionRate,
        score: weightedSubjectScore({
          classroomAverageRate,
          exitAverageRate,
        }),
      };
    })
    .sort((a, b) => {
      const scoreA = a.score ?? -1;
      const scoreB = b.score ?? -1;
      return scoreB - scoreA || a.subject.localeCompare(b.subject, "zh-Hans-CN");
    });
}

function weightedSubjectScore(subject: {
  classroomAverageRate: number | null;
  exitAverageRate: number | null;
}) {
  const parts: Array<[number | null, number]> = [
    [subject.exitAverageRate, SUBJECT_SCORE_EXIT_WEIGHT],
    [subject.classroomAverageRate, SUBJECT_SCORE_CLASSROOM_WEIGHT],
  ];
  const validParts = parts.filter(
    (part): part is [number, number] =>
      part[0] !== null && Number.isFinite(part[0]),
  );
  if (!validParts.length) return null;
  const totalWeight = validParts.reduce((sum, [, weight]) => sum + weight, 0);
  return (
    validParts.reduce((sum, [value, weight]) => sum + value * weight, 0) /
    totalWeight
  );
}

export function selectTemplateSubjects(subjects: SubjectPerformanceSummary[]) {
  const naturalWeakSubjects = getWeakSubjects(subjects);
  const naturalAdvantageSubjects = getAdvantageSubjects(
    subjects,
    naturalWeakSubjects,
  );
  const weakRelative = naturalWeakSubjects.length === 0;
  const advantageRelative = naturalAdvantageSubjects.length === 0;

  let weakSubjects = naturalWeakSubjects;
  let advantageSubjects = naturalAdvantageSubjects;

  if (!advantageSubjects.length) {
    advantageSubjects =
      pickHighestSubjects(subjects, weakSubjects, 1) ??
      pickHighestSubjects(subjects, [], 1) ??
      [];
  }

  if (!weakSubjects.length) {
    weakSubjects =
      pickLowestSubjects(subjects, advantageSubjects, 1) ??
      pickLowestSubjects(subjects, [], 1) ??
      [];
  }

  if (subjects.length > 1) {
    const weakNames = new Set(weakSubjects.map((subject) => subject.subject));
    const advantageNames = new Set(
      advantageSubjects.map((subject) => subject.subject),
    );
    const overlap = [...weakNames].some((subject) => advantageNames.has(subject));

    if (overlap && advantageRelative && !weakRelative) {
      weakSubjects = weakSubjects.filter(
        (subject) => !advantageNames.has(subject.subject),
      );
      if (!weakSubjects.length) {
        weakSubjects =
          pickLowestSubjects(naturalWeakSubjects, advantageSubjects, 1) ??
          pickLowestSubjects(subjects, advantageSubjects, 1) ??
          weakSubjects;
      }
    } else if (overlap && weakRelative && !advantageRelative) {
      advantageSubjects = advantageSubjects.filter(
        (subject) => !weakNames.has(subject.subject),
      );
      if (!advantageSubjects.length) {
        advantageSubjects =
          pickHighestSubjects(naturalAdvantageSubjects, weakSubjects, 1) ??
          pickHighestSubjects(subjects, weakSubjects, 1) ??
          advantageSubjects;
      }
    }
  }

  return {
    weakSubjects: weakSubjects.slice(0, TEMPLATE_SUBJECT_LIMIT),
    advantageSubjects: advantageSubjects.slice(0, TEMPLATE_SUBJECT_LIMIT),
    weakRelative,
    advantageRelative,
  };
}

function templateJudgmentRank(
  subject: SubjectPerformanceSummary,
  advantageNames: Set<string>,
  weakNames: Set<string>,
) {
  if (advantageNames.has(subject.subject)) return 0;
  if (weakNames.has(subject.subject)) return 1;
  return 2;
}

function formatWeakSubjectReasons(subject: SubjectPerformanceSummary) {
  const reasons: string[] = [];
  if (subject.score !== null && subject.score < SUBJECT_WEAK_SCORE_RATE) {
    reasons.push(`综合分 ${formatDetailRate(subject.score)} < 80%`);
  }
  if (
    subject.exitAverageRate !== null &&
    subject.exitAverageRate < SUBJECT_WEAK_EXIT_RATE
  ) {
    reasons.push(
      `出门测平均正确率 ${formatDetailRate(subject.exitAverageRate)} < 80%`,
    );
  }
  if (
    subject.attendanceAverageRate !== null &&
    subject.attendanceAverageRate < SUBJECT_WEAK_ATTENDANCE_RATE
  ) {
    reasons.push(`出勤 ${formatDetailRate(subject.attendanceAverageRate)} < 60%`);
  }
  return reasons.length ? reasons.join("；") : "按综合分相对靠后列入关注";
}

function getWeakSubjects(subjects: SubjectPerformanceSummary[]) {
  return subjects
    .filter((subject) => {
      return (
        (subject.score !== null && subject.score < SUBJECT_WEAK_SCORE_RATE) ||
        (subject.exitAverageRate !== null &&
          subject.exitAverageRate < SUBJECT_WEAK_EXIT_RATE) ||
        (subject.attendanceAverageRate !== null &&
          subject.attendanceAverageRate < SUBJECT_WEAK_ATTENDANCE_RATE)
      );
    })
    .sort((a, b) => {
      const scoreA = a.score ?? 1;
      const scoreB = b.score ?? 1;
      return scoreA - scoreB || b.missing - a.missing;
    })
    .slice(0, TEMPLATE_SUBJECT_LIMIT);
}

function getAdvantageSubjects(
  subjects: SubjectPerformanceSummary[],
  weakSubjects: SubjectPerformanceSummary[],
) {
  const weakNames = new Set(weakSubjects.map((subject) => subject.subject));
  const strong = subjects
    .filter((subject) => {
      if (weakNames.has(subject.subject)) return false;
      const attendanceOk =
        subject.attendanceAverageRate !== null &&
        subject.attendanceAverageRate >= SUBJECT_ADVANTAGE_ATTENDANCE_RATE;
      const exitOk =
        subject.exitAverageRate !== null &&
        subject.exitAverageRate >= SUBJECT_ADVANTAGE_EXIT_RATE;
      return (
        attendanceOk &&
        exitOk &&
        subject.score !== null &&
        subject.score >= SUBJECT_ADVANTAGE_SCORE_RATE
      );
    })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  return strong.slice(0, TEMPLATE_SUBJECT_LIMIT);
}

function pickHighestSubjects(
  subjects: SubjectPerformanceSummary[],
  excludedSubjects: SubjectPerformanceSummary[],
  limit: number,
) {
  const excluded = new Set(excludedSubjects.map((subject) => subject.subject));
  const picked = subjects
    .filter((subject) => !excluded.has(subject.subject))
    .sort(compareSubjectScoreDesc)
    .slice(0, limit);
  return picked.length ? picked : null;
}

function pickLowestSubjects(
  subjects: SubjectPerformanceSummary[],
  excludedSubjects: SubjectPerformanceSummary[],
  limit: number,
) {
  const excluded = new Set(excludedSubjects.map((subject) => subject.subject));
  const picked = subjects
    .filter((subject) => !excluded.has(subject.subject))
    .sort(compareSubjectScoreAsc)
    .slice(0, limit);
  return picked.length ? picked : null;
}

function compareSubjectScoreDesc(
  a: SubjectPerformanceSummary,
  b: SubjectPerformanceSummary,
) {
  const scoreA = a.score ?? -1;
  const scoreB = b.score ?? -1;
  return scoreB - scoreA || a.subject.localeCompare(b.subject, "zh-Hans-CN");
}

function compareSubjectScoreAsc(
  a: SubjectPerformanceSummary,
  b: SubjectPerformanceSummary,
) {
  const scoreA = a.score ?? -1;
  const scoreB = b.score ?? -1;
  return scoreA - scoreB || a.subject.localeCompare(b.subject, "zh-Hans-CN");
}

function formatSubjectList(
  subjects: SubjectPerformanceSummary[],
  fallback: string,
) {
  return subjects.length
    ? subjects.map((subject) => `【${subject.subject}】`).join("")
    : fallback;
}

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function pick<T>(items: T[], seed: number) {
  return items[Math.abs(seed) % items.length];
}
