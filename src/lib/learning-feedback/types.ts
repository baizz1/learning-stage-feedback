export const FEEDBACK_COLUMNS = [
  { key: "studentId", label: "学生ID", width: 92, align: "center" },
  { key: "studentName", label: "学生姓名", width: 106, align: "center" },
  { key: "lessonNumber", label: "课次讲数", width: 88, align: "center" },
  { key: "lessonName", label: "课次名称", width: 430, align: "left" },
  { key: "subject", label: "科目", width: 82, align: "center" },
  { key: "tutor", label: "专属辅师", width: 112, align: "center" },
  { key: "attendanceMinutes", label: "出勤时长（分钟）", width: 150, align: "center" },
  { key: "replayMinutes", label: "回放观看时长（分钟）", width: 170, align: "center" },
  { key: "completedMinutes", label: "完课时长（分钟）", width: 150, align: "center" },
  { key: "answeredCount", label: "答题数", width: 82, align: "center" },
  { key: "correctCount", label: "答题正确数", width: 112, align: "center" },
  { key: "questionCount", label: "总题数", width: 82, align: "center" },
  { key: "classAccuracy", label: "正确率", width: 94, align: "center" },
  { key: "exitScore", label: "出门测得分", width: 112, align: "center" },
  { key: "exitTotal", label: "出门测总分", width: 112, align: "center" },
  { key: "exitAccuracy", label: "出门测正确率", width: 126, align: "center" },
] as const;

export type FeedbackColumnKey = (typeof FEEDBACK_COLUMNS)[number]["key"];

export type LearningFeedbackRow = {
  sourceRow: number;
  studentKey: string;
  studentId: string;
  studentName: string;
  lessonNumber: number;
  lessonName: string;
  subject: string;
  tutor: string;
  attendanceMinutes: number | null;
  replayMinutes: number | null;
  completedMinutes: number | null;
  answeredCount?: number | null;
  correctCount?: number | null;
  questionCount?: number | null;
  classAccuracy?: number | null;
  exitScore: number | null;
  exitTotal: number | null;
  exitAccuracy: number | null;
  exitConfigured: boolean;
  exitCompleted: boolean;
  display: Record<FeedbackColumnKey, string>;
};

export type StudentOption = {
  key: string;
  id: string;
  name: string;
  rowCount: number;
};

export type ParsedLearningWorkbook = {
  fileName: string;
  sheetName: string;
  sourceTitle: string;
  headerRow: number;
  rows: LearningFeedbackRow[];
  students: StudentOption[];
  lessonNumbers: number[];
};

export type LessonSelection = {
  start: number;
  end: number;
};

export type AttendanceSummary = {
  total: number;
  excellent: number;
  fair: number;
  poor: number;
  unknown: number;
  averageRate: number | null;
};

export type PracticeSummary = {
  configured: number;
  completed: number;
  missing: number;
  excellent: number;
  good: number;
  weak: number;
  averageRate: number | null;
};

export type SubjectPerformanceSummary = {
  subject: string;
  rowCount: number;
  configured: number;
  completed: number;
  missing: number;
  attendanceAverageRate: number | null;
  classroomAverageRate: number | null;
  exitAverageRate: number | null;
  completionRate: number | null;
  score: number | null;
};

export type StudentFeedbackAnalysis = {
  studentKey: string;
  studentId: string;
  studentName: string;
  shortName: string;
  lessonStart: number;
  lessonEnd: number;
  rows: LearningFeedbackRow[];
  attendance: AttendanceSummary;
  practice: PracticeSummary;
  subjects: SubjectPerformanceSummary[];
};
