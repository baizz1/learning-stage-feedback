import type { FeedbackColumnKey, LearningFeedbackRow } from "./types";

const PARENT_EXCELLENT_ATTENDANCE_RATE = 0.85;
const PARENT_EXCELLENT_EXIT_RATE = 0.999;

const PROVINCE_PATTERN =
  /(?:黑龙江省?|内蒙古(?:自治区)?|新疆(?:维吾尔自治区)?|广西(?:壮族自治区)?|宁夏(?:回族自治区)?|西藏(?:自治区)?|香港(?:特别行政区)?|澳门(?:特别行政区)?|北京市?|天津市?|上海市?|重庆市?|河北省?|山西省?|辽宁省?|吉林省?|江苏省?|浙江省?|安徽省?|福建省?|江西省?|山东省?|河南省?|湖北省?|湖南省?|广东省?|海南省?|四川省?|贵州省?|云南省?|陕西省?|甘肃省?|青海省?|台湾省?)/g;

/** 去掉表头标题里的省份名称（多省份导出时后台只显示第一个省份，容易误导家长） */
export function stripProvinceFromTitle(title: string) {
  return title
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(PROVINCE_PATTERN, "")
        .replace(/[（(]\s*[）)]|【\s*】|\[\s*\]/g, "")
        .replace(/\s{2,}/g, " ")
        .trim(),
    )
    .join("\n")
    .trim();
}

export const PARENT_FEEDBACK_COLUMNS = [
  { key: "studentName", label: "学生姓名", width: 136, align: "center" },
  { key: "lessonNumber", label: "课次讲数", width: 104, align: "center" },
  { key: "lessonName", label: "课次名称", width: 360, align: "left" },
  { key: "subject", label: "科目", width: 96, align: "center" },
  { key: "attendanceMinutes", label: "出勤时长（分钟）", width: 144, align: "center" },
  { key: "replayMinutes", label: "回放观看时长（分钟）", width: 156, align: "center" },
  { key: "completedMinutes", label: "完课时长（分钟）", width: 148, align: "center" },
  { key: "answeredCount", label: "答题数", width: 108, align: "center" },
  { key: "correctCount", label: "答题正确数", width: 124, align: "center" },
  { key: "questionCount", label: "总题数", width: 108, align: "center" },
  { key: "classAccuracy", label: "正确率", width: 118, align: "center" },
  { key: "exitScore", label: "出门测得分", width: 134, align: "center" },
  { key: "exitAccuracy", label: "出门测正确率", width: 138, align: "center" },
] as const satisfies readonly {
  key: FeedbackColumnKey;
  label: string;
  width: number;
  align: "left" | "center";
}[];

export const PARENT_FEEDBACK_GROUPS = [
  { label: "基础情况", start: 0, end: 3 },
  { label: "出勤情况", start: 4, end: 6 },
  { label: "课堂参与", start: 7, end: 10 },
  { label: "课后练习", start: 11, end: 12 },
] as const;

export type ParentFeedbackColumnKey =
  (typeof PARENT_FEEDBACK_COLUMNS)[number]["key"];

export function parentFeedbackDisplayValue(
  row: LearningFeedbackRow,
  key: ParentFeedbackColumnKey,
) {
  if (key === "completedMinutes") {
    return isExcellentAttendance(row) ? "优秀👍" : rawDisplayValue(row, key);
  }

  if (key === "exitScore") {
    if (row.exitConfigured && !row.exitCompleted) return "及时补上";
    if (row.exitCompleted && isExcellentExitPractice(row)) return "优秀👍";
    return rawDisplayValue(row, key);
  }

  return rawDisplayValue(row, key);
}

function isExcellentAttendance(row: LearningFeedbackRow) {
  return (
    row.completedMinutes !== null &&
    Number.isFinite(row.completedMinutes) &&
    row.completedMinutes / 120 >= PARENT_EXCELLENT_ATTENDANCE_RATE
  );
}

function isExcellentExitPractice(row: LearningFeedbackRow) {
  return (
    row.exitAccuracy !== null &&
    Number.isFinite(row.exitAccuracy) &&
    row.exitAccuracy >= PARENT_EXCELLENT_EXIT_RATE
  );
}

function rawDisplayValue(row: LearningFeedbackRow, key: FeedbackColumnKey) {
  return row.display[key] || "-";
}
