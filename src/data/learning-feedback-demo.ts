import type {
  FeedbackColumnKey,
  LearningFeedbackRow,
  ParsedLearningWorkbook,
} from "@/lib/learning-feedback/types";

type DemoRowInput = {
  sourceRow: number;
  studentId: string;
  studentName: string;
  lessonNumber: number;
  subject: string;
  lessonName: string;
  attendance: number;
  replay: number;
  completed: number;
  exitScore: number | null;
  exitTotal: number | null;
};

export function createLearningFeedbackDemo(): ParsedLearningWorkbook {
  const rows = [
    demoRow({ sourceRow: 4, studentId: "S1001", studentName: "林知远", lessonNumber: 1, subject: "数学", lessonName: "01 【预备知识】初识集合搭体系", attendance: 122, replay: 0, completed: 122, exitScore: 90, exitTotal: 100 }),
    demoRow({ sourceRow: 5, studentId: "S1001", studentName: "林知远", lessonNumber: 1, subject: "英语", lessonName: "01 【阅读基础】长难句结构梳理", attendance: 118, replay: 12, completed: 130, exitScore: 85, exitTotal: 100 }),
    demoRow({ sourceRow: 6, studentId: "S1001", studentName: "林知远", lessonNumber: 2, subject: "数学", lessonName: "02 集合间的关系与运算", attendance: 125, replay: 0, completed: 125, exitScore: null, exitTotal: 100 }),
    demoRow({ sourceRow: 7, studentId: "S1002", studentName: "周语晴", lessonNumber: 1, subject: "语文", lessonName: "01 现代文阅读主旨判断", attendance: 0, replay: 0, completed: 0, exitScore: null, exitTotal: 100 }),
    demoRow({ sourceRow: 8, studentId: "S1002", studentName: "周语晴", lessonNumber: 2, subject: "历史", lessonName: "02 中国古代政治制度", attendance: 70, replay: 0, completed: 125, exitScore: 55, exitTotal: 100 }),
    demoRow({ sourceRow: 9, studentId: "S1003", studentName: "陈默", lessonNumber: 1, subject: "物理", lessonName: "01 初识运动学", attendance: 80, replay: 0, completed: 120, exitScore: null, exitTotal: null }),
    demoRow({ sourceRow: 10, studentId: "S1003", studentName: "陈默", lessonNumber: 2, subject: "物理", lessonName: "02 匀变速直线运动", attendance: 116, replay: 0, completed: 125, exitScore: 70, exitTotal: 100 }),
  ];
  const studentMap = new Map<string, { key: string; id: string; name: string; rowCount: number }>();
  rows.forEach((row) => {
    const current = studentMap.get(row.studentKey);
    if (current) current.rowCount += 1;
    else {
      studentMap.set(row.studentKey, {
        key: row.studentKey,
        id: row.studentId,
        name: row.studentName,
        rowCount: 1,
      });
    }
  });
  return {
    fileName: "示例-学情阶段反馈.xlsx",
    sheetName: "学情阶段反馈",
    sourceTitle: "高中同步课学情反馈\n示例数据，仅用于预览操作流程",
    headerRow: 3,
    rows,
    students: [...studentMap.values()],
    lessonNumbers: [1, 2],
  };
}

function demoRow(input: DemoRowInput): LearningFeedbackRow {
  const exitConfigured = input.exitTotal !== null;
  const exitCompleted = exitConfigured && input.exitScore !== null;
  const exitAccuracy = exitCompleted
    ? (input.exitScore as number) / (input.exitTotal as number)
    : null;
  const display = {
    studentId: input.studentId,
    studentName: input.studentName,
    lessonNumber: String(input.lessonNumber),
    lessonName: input.lessonName,
    subject: input.subject,
    tutor: "示例辅师",
    attendanceMinutes: input.attendance.toFixed(2),
    replayMinutes: input.replay.toFixed(2),
    completedMinutes: input.completed.toFixed(2),
    answeredCount: "-",
    correctCount: "-",
    questionCount: "-",
    classAccuracy: "-",
    exitScore: input.exitScore === null ? "-" : input.exitScore.toFixed(2),
    exitTotal: input.exitTotal === null ? "-" : input.exitTotal.toFixed(2),
    exitAccuracy: exitAccuracy === null ? "-" : `${(exitAccuracy * 100).toFixed(2)}%`,
  } satisfies Record<FeedbackColumnKey, string>;

  return {
    sourceRow: input.sourceRow,
    studentKey: `${input.studentId}::${input.studentName}`,
    studentId: input.studentId,
    studentName: input.studentName,
    lessonNumber: input.lessonNumber,
    lessonName: input.lessonName,
    subject: input.subject,
    tutor: "示例辅师",
    attendanceMinutes: input.attendance,
    replayMinutes: input.replay,
    completedMinutes: input.completed,
    exitScore: input.exitScore,
    exitTotal: input.exitTotal,
    exitAccuracy,
    exitConfigured,
    exitCompleted,
    display,
  };
}
