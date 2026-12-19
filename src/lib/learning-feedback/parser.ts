import {
  FEEDBACK_COLUMNS,
  type FeedbackColumnKey,
  type LearningFeedbackRow,
  type ParsedLearningWorkbook,
  type StudentOption,
} from "./types";

const FIELD_ALIASES: Record<FeedbackColumnKey, string[]> = {
  studentId: ["学生ID", "学员ID"],
  studentName: ["学生姓名", "学员姓名", "姓名"],
  lessonNumber: ["课次讲数", "讲次", "课次"],
  lessonName: ["课次名称", "课程名称"],
  subject: ["科目", "学科"],
  tutor: ["专属辅师", "辅师", "跟课老师"],
  attendanceMinutes: ["出勤时长（分钟）", "出勤时长(分钟)", "出勤时长"],
  replayMinutes: [
    "回放观看时长（分钟）",
    "回放观看时长(分钟)",
    "回放观看时长",
  ],
  completedMinutes: ["完课时长（分钟）", "完课时长(分钟)", "完课时长"],
  answeredCount: ["答题数"],
  correctCount: ["答题正确数"],
  questionCount: ["总题数"],
  classAccuracy: ["正确率", "课堂正确率"],
  exitScore: ["出门测得分"],
  exitTotal: ["出门测总分"],
  exitAccuracy: ["出门测正确率"],
};

const REQUIRED_FIELDS: FeedbackColumnKey[] = [
  "studentName",
  "lessonNumber",
  "attendanceMinutes",
  "replayMinutes",
  "completedMinutes",
  "exitScore",
  "exitTotal",
];

export async function parseLearningFeedbackWorkbook(
  file: File,
): Promise<ParsedLearningWorkbook> {
  return parseLearningFeedbackArrayBuffer(await file.arrayBuffer(), file.name);
}

export async function parseLearningFeedbackArrayBuffer(
  buffer: ArrayBuffer,
  fileName = "学情反馈.xlsx",
): Promise<ParsedLearningWorkbook> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, {
    type: "array",
    raw: true,
    cellDates: false,
  });

  const sheetName = workbook.SheetNames.find((name) =>
    normalizeHeader(name).includes("学情阶段反馈"),
  );
  if (!sheetName) {
    throw new Error(
      "没有找到“学情阶段反馈”工作表，请确认导入的是学情汇总文件。",
    );
  }

  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });
  const formattedRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: null,
    blankrows: true,
  });

  const headerRow = findHeaderRow(formattedRows);
  if (headerRow < 0) {
    throw new Error(
      "找到了反馈表，但没有识别到学生姓名、课次和出勤等必要列。请检查表头是否完整。",
    );
  }

  const indexes = buildColumnIndexes(formattedRows[headerRow]);
  const missingFields = REQUIRED_FIELDS.filter((field) => indexes[field] === -1);
  if (missingFields.length) {
    const labels = missingFields.map(
      (field) => FEEDBACK_COLUMNS.find((column) => column.key === field)?.label ?? field,
    );
    throw new Error(`反馈表缺少必要列：${labels.join("、")}。`);
  }

  const parsedRows: LearningFeedbackRow[] = [];

  for (let sourceIndex = headerRow + 1; sourceIndex < formattedRows.length; sourceIndex += 1) {
    const formatted = formattedRows[sourceIndex] ?? [];
    const raw = rawRows[sourceIndex] ?? [];
    const studentName = cellText(formatted[indexes.studentName]);
    const lessonNumber = parseNumber(raw[indexes.lessonNumber] ?? formatted[indexes.lessonNumber]);
    if (!studentName || lessonNumber === null) continue;

    const studentId = cellText(formatted[indexes.studentId]) || "未提供ID";
    const lessonName = cellText(formatted[indexes.lessonName]);
    const studentKey = `${studentId}::${studentName}`;
    const exitScore = parseNumber(raw[indexes.exitScore] ?? formatted[indexes.exitScore]);
    const exitTotal = parseNumber(raw[indexes.exitTotal] ?? formatted[indexes.exitTotal]);
    const totalCell = formatted[indexes.exitTotal] ?? raw[indexes.exitTotal];
    const exitConfigured = !isBlankOrDash(totalCell) && exitTotal !== null && exitTotal > 0;
    const statedAccuracy = parsePercent(
      raw[indexes.exitAccuracy] ?? formatted[indexes.exitAccuracy],
    );
    const exitAccuracy = exitConfigured
      ? statedAccuracy ??
        (exitScore !== null && exitTotal ? clampRatio(exitScore / exitTotal) : null)
      : null;
    const exitCompleted = exitConfigured && exitAccuracy !== null;

    const display = Object.fromEntries(
      FEEDBACK_COLUMNS.map((column) => {
        const index = indexes[column.key];
        return [
          column.key,
          index >= 0 ? displayText(formatted[index] ?? raw[index]) : "-",
        ];
      }),
    ) as Record<FeedbackColumnKey, string>;

    const row: LearningFeedbackRow = {
      sourceRow: sourceIndex + 1,
      studentKey,
      studentId,
      studentName,
      lessonNumber,
      lessonName,
      subject: cellText(formatted[indexes.subject]),
      tutor: cellText(formatted[indexes.tutor]),
      attendanceMinutes: parseNumber(
        raw[indexes.attendanceMinutes] ?? formatted[indexes.attendanceMinutes],
      ),
      replayMinutes: parseNumber(
        raw[indexes.replayMinutes] ?? formatted[indexes.replayMinutes],
      ),
      completedMinutes: parseNumber(
        raw[indexes.completedMinutes] ?? formatted[indexes.completedMinutes],
      ),
      answeredCount: parseNumber(
        raw[indexes.answeredCount] ?? formatted[indexes.answeredCount],
      ),
      correctCount: parseNumber(
        raw[indexes.correctCount] ?? formatted[indexes.correctCount],
      ),
      questionCount: parseNumber(
        raw[indexes.questionCount] ?? formatted[indexes.questionCount],
      ),
      classAccuracy: parsePercent(
        raw[indexes.classAccuracy] ?? formatted[indexes.classAccuracy],
      ),
      exitScore,
      exitTotal,
      exitAccuracy,
      exitConfigured,
      exitCompleted,
      display,
    };
    parsedRows.push(row);
  }

  const rows = mergeSupplementLessonRows(parsedRows);

  if (!rows.length) {
    throw new Error("反馈表中没有识别到有效的学生课程记录。");
  }

  const studentMap = new Map<string, StudentOption>();
  const lessons = new Set<number>();
  rows.forEach((row) => {
    lessons.add(row.lessonNumber);
    const existing = studentMap.get(row.studentKey);
    if (existing) {
      existing.rowCount += 1;
    } else {
      studentMap.set(row.studentKey, {
        key: row.studentKey,
        id: row.studentId,
        name: row.studentName,
        rowCount: 1,
      });
    }
  });

  return {
    fileName,
    sheetName,
    sourceTitle: findSourceTitle(formattedRows, headerRow, fileName),
    headerRow: headerRow + 1,
    rows,
    students: [...studentMap.values()],
    lessonNumbers: [...lessons].sort((a, b) => a - b),
  };
}

export function isSupplementLessonName(lessonName: string) {
  return lessonName.trim().startsWith("补");
}

export function normalizeSupplementLessonName(lessonName: string) {
  const trimmed = lessonName.trim();
  return isSupplementLessonName(trimmed)
    ? trimmed.replace(/^补\s*/, "").trim()
    : trimmed;
}

export function mergeSupplementLessonRows(rows: LearningFeedbackRow[]) {
  const mergedRows: LearningFeedbackRow[] = [];
  const primaryRows = new Map<string, LearningFeedbackRow>();
  const supplements: LearningFeedbackRow[] = [];

  rows.forEach((row) => {
    const normalizedRow = normalizeSupplementRow(row);
    const key = lessonMergeKey(normalizedRow);

    if (isSupplementLessonName(row.lessonName)) {
      supplements.push(normalizedRow);
      return;
    }

    mergedRows.push(normalizedRow);
    if (!primaryRows.has(key)) {
      primaryRows.set(key, normalizedRow);
    }
  });

  supplements.forEach((row) => {
    const key = lessonMergeKey(row);
    const primary = primaryRows.get(key);
    if (primary) {
      mergeTimingMinutes(primary, row);
      return;
    }
    mergedRows.push(row);
    primaryRows.set(key, row);
  });

  return mergedRows.sort(
    (a, b) => a.lessonNumber - b.lessonNumber || a.sourceRow - b.sourceRow,
  );
}

function normalizeSupplementRow(row: LearningFeedbackRow): LearningFeedbackRow {
  const lessonName = normalizeSupplementLessonName(row.lessonName);
  if (lessonName === row.lessonName) return row;
  return {
    ...row,
    lessonName,
    display: {
      ...row.display,
      lessonName,
    },
  };
}

function lessonMergeKey(row: LearningFeedbackRow) {
  return [
    row.studentKey,
    normalizeHeader(row.subject),
    row.lessonNumber,
    normalizeHeader(row.lessonName),
  ].join("::");
}

function mergeTimingMinutes(target: LearningFeedbackRow, source: LearningFeedbackRow) {
  target.attendanceMinutes = addNullableNumbers(
    target.attendanceMinutes,
    source.attendanceMinutes,
  );
  target.replayMinutes = addNullableNumbers(target.replayMinutes, source.replayMinutes);
  target.completedMinutes = addNullableNumbers(
    target.completedMinutes,
    source.completedMinutes,
  );
  target.display.attendanceMinutes = formatMinuteDisplay(target.attendanceMinutes);
  target.display.replayMinutes = formatMinuteDisplay(target.replayMinutes);
  target.display.completedMinutes = formatMinuteDisplay(target.completedMinutes);
}

function addNullableNumbers(left: number | null, right: number | null) {
  if (left === null && right === null) return null;
  return (left ?? 0) + (right ?? 0);
}

function formatMinuteDisplay(value: number | null) {
  return value === null ? "-" : value.toFixed(2);
}

function findHeaderRow(rows: unknown[][]) {
  const maxRows = Math.min(rows.length, 20);
  for (let rowIndex = 0; rowIndex < maxRows; rowIndex += 1) {
    const values = new Set((rows[rowIndex] ?? []).map(normalizeHeader));
    const matches = REQUIRED_FIELDS.filter((field) =>
      FIELD_ALIASES[field].some((alias) => values.has(normalizeHeader(alias))),
    ).length;
    if (matches >= REQUIRED_FIELDS.length - 1 && values.has("学生姓名")) {
      return rowIndex;
    }
  }
  return -1;
}

function buildColumnIndexes(header: unknown[]) {
  const normalized = header.map(normalizeHeader);
  return Object.fromEntries(
    (Object.keys(FIELD_ALIASES) as FeedbackColumnKey[]).map((field) => {
      const aliases = FIELD_ALIASES[field].map(normalizeHeader);
      return [field, normalized.findIndex((value) => aliases.includes(value))];
    }),
  ) as Record<FeedbackColumnKey, number>;
}

function findSourceTitle(rows: unknown[][], headerRow: number, fileName: string) {
  for (let row = 0; row < headerRow; row += 1) {
    for (const cell of rows[row] ?? []) {
      const text = cellText(cell);
      if (text.includes("学情") && text.length >= 4) return text;
    }
  }
  return fileName.replace(/\.(xlsx?|xls)$/i, "");
}

function normalizeHeader(value: unknown) {
  return cellText(value)
    .replace(/[\s\u00a0]+/g, "")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")");
}

function cellText(value: unknown) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function displayText(value: unknown) {
  const text = cellText(value);
  return text || "-";
}

function isBlankOrDash(value: unknown) {
  const text = cellText(value).replace(/[—–－]/g, "-");
  return !text || text === "-";
}

export function parseNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (isBlankOrDash(value)) return null;
  const parsed = Number(cellText(value).replace(/,/g, "").replace(/%$/, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parsePercent(value: unknown): number | null {
  if (isBlankOrDash(value)) return null;
  const text = cellText(value);
  const parsed = parseNumber(value);
  if (parsed === null) return null;
  if (text.includes("%") || Math.abs(parsed) > 1) return clampRatio(parsed / 100);
  return clampRatio(parsed);
}

function clampRatio(value: number) {
  return Math.max(0, value);
}
