const test = require("node:test");
const assert = require("node:assert/strict");

const {
  adaptiveSelectionForStudent,
  analyzeStudentRows,
  createCompletionFeedbackDetails,
  createParentFeedback,
  formatPercent,
  friendlyName,
  getCompletionFeedbackSubjects,
  getTemplateSubjectJudgmentDetails,
  rowsForStudent,
} = require("../.test-build/lib/learning-feedback/analysis.js");
const {
  parseLearningFeedbackArrayBuffer,
} = require("../.test-build/lib/learning-feedback/parser.js");
const {
  PARENT_FEEDBACK_COLUMNS,
  parentFeedbackDisplayValue,
} = require("../.test-build/lib/learning-feedback/presentation.js");
const XLSX = require("xlsx");

function row(overrides = {}) {
  const lessonNumber = overrides.lessonNumber ?? 1;
  const item = {
    sourceRow: overrides.sourceRow ?? lessonNumber + 3,
    studentKey: overrides.studentKey ?? "1001::吴可飞",
    studentId: overrides.studentId ?? "1001",
    studentName: overrides.studentName ?? "吴可飞",
    lessonNumber,
    lessonName: "课程",
    subject: "数学",
    tutor: "刘老师",
    attendanceMinutes: 90,
    replayMinutes: 0,
    completedMinutes: 100,
    exitScore: 90,
    exitTotal: 100,
    exitAccuracy: 0.9,
    exitConfigured: true,
    exitCompleted: true,
    display: {},
    ...overrides,
  };
  item.display = {
    studentId: item.studentId,
    studentName: item.studentName,
    lessonNumber: String(item.lessonNumber),
    lessonName: item.lessonName,
    subject: item.subject,
    tutor: item.tutor,
    attendanceMinutes:
      item.attendanceMinutes === null ? "-" : Number(item.attendanceMinutes).toFixed(2),
    replayMinutes:
      item.replayMinutes === null ? "-" : Number(item.replayMinutes).toFixed(2),
    completedMinutes:
      item.completedMinutes === null ? "-" : Number(item.completedMinutes).toFixed(2),
    answeredCount: "-",
    correctCount: "-",
    questionCount: "-",
    classAccuracy: "-",
    exitScore: item.exitScore === null ? "-" : Number(item.exitScore).toFixed(2),
    exitTotal: item.exitTotal === null ? "-" : Number(item.exitTotal).toFixed(2),
    exitAccuracy:
      item.exitAccuracy === null ? "-" : `${(Number(item.exitAccuracy) * 100).toFixed(2)}%`,
    ...item.display,
  };
  return item;
}

function workbookBufferFromRows(rows) {
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.aoa_to_sheet([
    ["暑假同步课学情阶段反馈"],
    [
      "学生ID",
      "学生姓名",
      "课次讲数",
      "课次名称",
      "科目",
      "专属辅师",
      "出勤时长（分钟）",
      "回放观看时长（分钟）",
      "完课时长（分钟）",
      "出门测得分",
      "出门测总分",
      "出门测正确率",
    ],
    ...rows,
  ]);
  XLSX.utils.book_append_sheet(workbook, worksheet, "学情阶段反馈表");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

test("底层范围筛选会保留同一学生同一课次的全部原始课程行", () => {
  const rows = [
    row({ sourceRow: 4, lessonNumber: 1, subject: "数学" }),
    row({ sourceRow: 5, lessonNumber: 1, subject: "数学", lessonName: "补01" }),
    row({ sourceRow: 6, lessonNumber: 2, subject: "英语" }),
    row({ sourceRow: 7, studentKey: "1002::李同学" }),
  ];
  const selected = rowsForStudent(rows, "1001::吴可飞", { start: 1, end: 1 });
  assert.equal(selected.length, 2);
  assert.deepEqual(selected.map((item) => item.sourceRow), [4, 5]);
});

test("解析阶段将补课行的三项时长合并到原课次", async () => {
  const parsed = await parseLearningFeedbackArrayBuffer(
    workbookBufferFromRows([
      [
        "1001",
        "李同学",
        1,
        "01 【元素化合物】钠与氯气性质的分析",
        "化学",
        "刘老师",
        50,
        20,
        70,
        80,
        100,
        "80%",
      ],
      [
        "1001",
        "李同学",
        1,
        "补01 【元素化合物】钠与氯气性质的分析",
        "化学",
        "刘老师",
        30,
        10,
        40,
        "-",
        "-",
        "-",
      ],
    ]),
  );

  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.students[0].rowCount, 1);
  assert.equal(parsed.rows[0].lessonName, "01 【元素化合物】钠与氯气性质的分析");
  assert.equal(parsed.rows[0].attendanceMinutes, 80);
  assert.equal(parsed.rows[0].replayMinutes, 30);
  assert.equal(parsed.rows[0].completedMinutes, 110);
  assert.equal(parsed.rows[0].display.completedMinutes, "110.00");
});

test("自适应范围按每个学生从第1讲到本人最高讲次计算", () => {
  const rows = [
    row({ sourceRow: 4, lessonNumber: 1, studentKey: "1001::吴可飞" }),
    row({ sourceRow: 5, lessonNumber: 3, studentKey: "1001::吴可飞" }),
    row({ sourceRow: 6, lessonNumber: 2, studentKey: "1002::李同学" }),
  ];

  assert.deepEqual(adaptiveSelectionForStudent(rows, "1001::吴可飞"), {
    start: 1,
    end: 3,
  });
  assert.deepEqual(adaptiveSelectionForStudent(rows, "1002::李同学"), {
    start: 1,
    end: 2,
  });
  assert.equal(adaptiveSelectionForStudent(rows, "1003::不存在"), null);
});

test("分析结果可沿用自适应范围的起始讲次", () => {
  const analysis = analyzeStudentRows(
    [row({ lessonNumber: 2, sourceRow: 6 })],
    { lessonStart: 1 },
  );
  assert.ok(analysis);
  assert.equal(analysis.lessonStart, 1);
  assert.equal(analysis.lessonEnd, 2);
});

test("出勤阈值按完课时长除以120分钟分类", () => {
  const analysis = analyzeStudentRows([
    row({ completedMinutes: 102 }),
    row({ sourceRow: 5, completedMinutes: 72 }),
    row({ sourceRow: 6, completedMinutes: 71 }),
  ]);
  assert.ok(analysis);
  assert.equal(analysis.attendance.excellent, 1);
  assert.equal(analysis.attendance.fair, 1);
  assert.equal(analysis.attendance.poor, 1);
});

test("百分比展示允许完课率超过100%", () => {
  assert.equal(formatPercent(135 / 120), "113%");
});

test("出勤、回放和完课时长全为0时按缺勤处理", () => {
  const analysis = analyzeStudentRows([
    row({ attendanceMinutes: 0, replayMinutes: 0, completedMinutes: 0 }),
  ]);
  assert.ok(analysis);
  assert.equal(analysis.attendance.poor, 1);
  assert.equal(analysis.attendance.unknown, 0);
  assert.equal(analysis.attendance.averageRate, 0);
});

test("未设置出门测会排除，已设置但横线记录会计为未提交", () => {
  const analysis = analyzeStudentRows([
    row({ exitConfigured: false, exitCompleted: false, exitTotal: null, exitAccuracy: null }),
    row({ sourceRow: 5, exitConfigured: true, exitCompleted: false, exitScore: null, exitAccuracy: null }),
  ]);
  assert.ok(analysis);
  assert.equal(analysis.practice.configured, 1);
  assert.equal(analysis.practice.completed, 0);
  assert.equal(analysis.practice.missing, 1);
});

test("出门测正确率按80%和60%分档", () => {
  const analysis = analyzeStudentRows([
    row({ exitAccuracy: 0.8 }),
    row({ sourceRow: 5, exitAccuracy: 0.6 }),
    row({ sourceRow: 6, exitAccuracy: 0.59 }),
  ]);
  assert.ok(analysis);
  assert.equal(analysis.practice.excellent, 1);
  assert.equal(analysis.practice.good, 1);
  assert.equal(analysis.practice.weak, 1);
});

test("家长版表格图片会隐藏敏感列并保留预处理后的列顺序", () => {
  assert.deepEqual(
    PARENT_FEEDBACK_COLUMNS.map((column) => column.key),
    [
      "studentName",
      "lessonNumber",
      "lessonName",
      "subject",
      "attendanceMinutes",
      "replayMinutes",
      "completedMinutes",
      "answeredCount",
      "correctCount",
      "questionCount",
      "classAccuracy",
      "exitScore",
      "exitAccuracy",
    ],
  );
  assert.equal(PARENT_FEEDBACK_COLUMNS.some((column) => column.key === "studentId"), false);
  assert.equal(PARENT_FEEDBACK_COLUMNS.some((column) => column.key === "tutor"), false);
  assert.equal(PARENT_FEEDBACK_COLUMNS.some((column) => column.key === "exitTotal"), false);
});

test("家长版表格图片会预处理完课和出门测展示值", () => {
  assert.equal(
    parentFeedbackDisplayValue(row({ completedMinutes: 102 }), "completedMinutes"),
    "优秀👍",
  );
  assert.equal(
    parentFeedbackDisplayValue(row({ completedMinutes: 101.9 }), "completedMinutes"),
    "101.90",
  );
  assert.equal(
    parentFeedbackDisplayValue(row({ exitAccuracy: 1, exitScore: 100 }), "exitScore"),
    "优秀👍",
  );
  assert.equal(
    parentFeedbackDisplayValue(row({ exitAccuracy: 0.9, exitScore: 90 }), "exitScore"),
    "90.00",
  );
  assert.equal(
    parentFeedbackDisplayValue(
      row({ exitCompleted: false, exitScore: null, exitAccuracy: null }),
      "exitScore",
    ),
    "及时补上",
  );
  assert.equal(
    parentFeedbackDisplayValue(
      row({
        exitConfigured: false,
        exitCompleted: false,
        exitScore: null,
        exitTotal: null,
        exitAccuracy: null,
      }),
      "exitScore",
    ),
    "-",
  );
});

test("默认反馈使用暑假综合模板，并按科目回填优势和薄弱项", () => {
  const analysis = analyzeStudentRows([
    row({
      studentKey: "1001::李俊杰",
      studentName: "李俊杰",
      subject: "数学",
      attendanceMinutes: 100,
      completedMinutes: 100,
      exitAccuracy: 0.95,
    }),
    row({
      sourceRow: 5,
      studentKey: "1001::李俊杰",
      studentName: "李俊杰",
      subject: "英语",
      attendanceMinutes: 90,
      completedMinutes: 100,
      exitAccuracy: 0.5,
    }),
    row({
      sourceRow: 6,
      studentKey: "1001::李俊杰",
      studentName: "李俊杰",
      subject: "化学",
      attendanceMinutes: 95,
      completedMinutes: 100,
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis);
  assert.match(feedback, /家长您好，结合俊杰暑假上课、出门测情况跟您同步一份学情反馈/);
  assert.match(feedback, /现有化学第1讲出门测未完成，麻烦督促孩子尽快补齐/);
  assert.match(feedback, /俊杰目前薄弱科目为/);
  assert.match(feedback, /【英语】/);
  assert.match(feedback, /优势科目为【数学】/);
  assert.doesNotMatch(feedback, /薄弱科目为【英语】【化学】|薄弱科目为【化学】/);
  assert.match(feedback, /高一新阶段，我们陪伴孩子共同进步！/);
  assert.doesNotMatch(feedback, /李俊杰目前薄弱/);
  assert.doesNotMatch(feedback, /从暑假这阶段/);
});

test("未完成出门测只进入待补提醒，不把已完成高正确率科目判为薄弱", () => {
  const analysis = analyzeStudentRows([
    row({
      studentKey: "2949024::吴可飞",
      studentId: "2949024",
      studentName: "吴可飞",
      lessonNumber: 1,
      subject: "数学",
      attendanceMinutes: 121.68,
      replayMinutes: 0,
      completedMinutes: 121.68,
      exitAccuracy: 1,
    }),
    row({
      sourceRow: 5,
      studentKey: "2949024::吴可飞",
      studentId: "2949024",
      studentName: "吴可飞",
      lessonNumber: 1,
      subject: "英语",
      attendanceMinutes: 123.17,
      replayMinutes: 67.67,
      completedMinutes: 190.83,
      exitAccuracy: 0.85,
    }),
    row({
      sourceRow: 6,
      studentKey: "2949024::吴可飞",
      studentId: "2949024",
      studentName: "吴可飞",
      lessonNumber: 2,
      subject: "数学",
      attendanceMinutes: 125.73,
      replayMinutes: 0,
      completedMinutes: 125.73,
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
    row({
      sourceRow: 7,
      studentKey: "2949024::吴可飞",
      studentId: "2949024",
      studentName: "吴可飞",
      lessonNumber: 2,
      subject: "英语",
      attendanceMinutes: 125.5,
      replayMinutes: 0,
      completedMinutes: 125.5,
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
  ]);

  assert.ok(analysis);
  const feedback = createParentFeedback(analysis);
  assert.match(
    feedback,
    /现有数学第2讲、英语第2讲出门测未完成，麻烦督促孩子尽快补齐/,
  );
  assert.doesNotMatch(feedback, /薄弱科目为【英语】【数学】|薄弱科目为【数学】【英语】/);
  assert.match(feedback, /相对需要关注的科目为【英语】/);
  assert.match(feedback, /优势科目为【数学】/);
});

test("综合模板只缺出门测时只提示出门测补齐", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "数学",
      attendanceMinutes: 90,
      completedMinutes: 100,
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis);
  assert.match(feedback, /现有数学第1讲出门测未完成，麻烦督促孩子尽快补齐/);
  assert.doesNotMatch(feedback, /还没有看完整|课程未观看/);
});

test("综合模板全部很强时补充相对薄弱而不硬写薄弱科目", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "数学",
      completedMinutes: 120,
      exitAccuracy: 1,
      display: { classAccuracy: "98.00%" },
    }),
    row({
      sourceRow: 5,
      subject: "英语",
      completedMinutes: 120,
      exitAccuracy: 0.98,
      display: { classAccuracy: "96.00%" },
    }),
    row({
      sourceRow: 6,
      subject: "语文",
      completedMinutes: 120,
      exitAccuracy: 0.96,
      display: { classAccuracy: "96.00%" },
    }),
  ]);

  assert.ok(analysis);
  const feedback = createParentFeedback(analysis);
  assert.match(feedback, /优势科目为【数学】【英语】/);
  assert.match(feedback, /相对需要关注的科目为【语文】/);
  assert.doesNotMatch(feedback, /目前薄弱科目为/);
  const details = getTemplateSubjectJudgmentDetails(analysis);
  assert.deepEqual(
    details.map((detail) => `${detail.subject}=${detail.label}`),
    ["数学=优势科目", "英语=优势科目", "语文=相对薄弱科目"],
  );
  assert.match(details[2].reason, /按综合分最低补充/);
});

test("综合模板全部偏弱时补充相对优势而不硬写优势科目", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "数学",
      completedMinutes: 120,
      exitAccuracy: 0.78,
      display: { classAccuracy: "78.00%" },
    }),
    row({
      sourceRow: 5,
      subject: "英语",
      completedMinutes: 120,
      exitAccuracy: 0.72,
      display: { classAccuracy: "72.00%" },
    }),
    row({
      sourceRow: 6,
      subject: "物理",
      completedMinutes: 120,
      exitAccuracy: 0.65,
      display: { classAccuracy: "65.00%" },
    }),
  ]);

  assert.ok(analysis);
  const feedback = createParentFeedback(analysis);
  assert.match(feedback, /薄弱科目为【物理】【英语】/);
  assert.match(feedback, /相对优势科目为【数学】/);
  assert.doesNotMatch(feedback, /；优势科目为【数学】/);
  const details = getTemplateSubjectJudgmentDetails(analysis);
  assert.deepEqual(
    details.map((detail) => `${detail.subject}=${detail.label}`),
    ["数学=相对优势科目", "英语=薄弱科目", "物理=薄弱科目"],
  );
  assert.match(details[0].reason, /按综合分最高补充/);
  assert.match(details[1].reason, /综合分 72% < 80%/);
});

test("综合模板只缺课程未看完整时只提示补完回放", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "英语",
      attendanceMinutes: 30,
      completedMinutes: 50,
      exitCompleted: true,
      exitAccuracy: 0.88,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis);
  assert.match(feedback, /现有第1讲英语课程还没有看完整，建议及时补完回放/);
  assert.doesNotMatch(feedback, /出门测未完成/);
  assert.doesNotMatch(feedback, /课程未观看/);
});

test("综合模板课程和出门测都缺时合并为一句提醒", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "化学",
      attendanceMinutes: 0,
      replayMinutes: 0,
      completedMinutes: 50,
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis);
  assert.match(
    feedback,
    /现有第1讲化学课程还没有看完整，建议及时补完回放；化学第1讲出门测未完成，也麻烦督促孩子尽快补齐/,
  );
  assert.doesNotMatch(feedback, /课程未观看/);
});

test("综合模板课程和出门测都完成时不出现待补提醒", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "语文",
      attendanceMinutes: 100,
      completedMinutes: 100,
      exitCompleted: true,
      exitAccuracy: 0.95,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis);
  assert.doesNotMatch(feedback, /麻烦督促孩子尽快补齐/);
  assert.doesNotMatch(feedback, /未观看|还没有看完整/);
  assert.doesNotMatch(feedback, /出门测未完成/);
});

test("简短说法仍保留原来的事实建议风格，且不含表情口号", () => {
  const analysis = analyzeStudentRows([
    row({ attendanceMinutes: 30, completedMinutes: 100, exitCompleted: false, exitScore: null, exitAccuracy: null }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "concise", 0);
  assert.match(feedback, /可飞妈妈/);
  assert.match(feedback, /回放|学习时长|出勤/);
  assert.match(feedback, /未提交|没有提交|尚未完成|需要补交|补齐/);
  assert.doesNotMatch(feedback, /\[加油\]|【加油】|👍|😊/);
});

test("进度激励模板在课程和出门测完成时展示双完成状态", () => {
  const analysis = analyzeStudentRows([
    row({
      studentKey: "1001::李俊杰",
      studentName: "李俊杰",
      attendanceMinutes: 120,
      completedMinutes: 120,
      exitCompleted: true,
      exitAccuracy: 0.9,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "progress");
  assert.match(feedback, /俊杰家长，咱们高一暑假课程已经进展到第4天/);
  assert.match(feedback, /课程： 已完成✔/);
  assert.match(feedback, /出门测:已完成✔/);
  assert.match(feedback, /在众多同学中你已经脱颖而出了/);
  assert.match(feedback, /做到问题不过夜\[加油\]/);
});

test("进度激励模板按缺课和缺出门测切换状态文案", () => {
  const analysis = analyzeStudentRows([
    row({
      attendanceMinutes: 40,
      completedMinutes: 50,
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "progress");
  assert.match(feedback, /课程： 部分完成✔ 未看完的课程需及时补充哦/);
  assert.match(feedback, /出门测:有遗漏~❌ （需及时补充哦~）/);
  assert.doesNotMatch(feedback, /在众多同学中你已经脱颖而出了/);
});

test("进度激励模板支持手动设置课程进展天数", () => {
  const analysis = analyzeStudentRows([
    row({
      studentName: "李俊杰",
      attendanceMinutes: 120,
      completedMinutes: 120,
      exitCompleted: true,
      exitAccuracy: 0.9,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "progress", 0, {
    progressDay: 6,
  });
  assert.match(feedback, /俊杰家长，咱们高一暑假课程已经进展到第6天/);
});

test("阶段详评会列出出勤不足课程且避免重复描述100分钟", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "数学",
      lessonNumber: 1,
      completedMinutes: 120,
      display: { classAccuracy: "90%" },
      exitAccuracy: 0.9,
    }),
    row({
      sourceRow: 5,
      subject: "物理",
      lessonNumber: 3,
      completedMinutes: 80,
      display: { classAccuracy: "88%" },
      exitAccuracy: 0.9,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "detailed");
  const attendanceLine = feedback
    .split("\n")
    .find((line) => line.startsWith("📚"));
  assert.ok(attendanceLine);
  assert.match(attendanceLine, /部分课程的上课完成情况还是不错/);
  assert.match(attendanceLine, /不过物理第 3 讲课程还需要补充观看/);
  assert.doesNotMatch(attendanceLine, /不足 100 分钟/);
});

test("阶段详评家长版中间三块使用家长沟通口吻", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "数学",
      lessonNumber: 1,
      completedMinutes: 120,
      display: { classAccuracy: "90%" },
      exitAccuracy: 0.9,
    }),
    row({
      sourceRow: 5,
      subject: "物理",
      lessonNumber: 2,
      completedMinutes: 80,
      display: { classAccuracy: "-" },
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "detailed");
  const fixedLines = feedback
    .split("\n")
    .filter((line) => /^[📚💡📝]/u.test(line));
  assert.equal(fixedLines.length, 3);
  assert.match(fixedLines.join("\n"), /孩子/);
  assert.match(fixedLines.join("\n"), /您|烦请/);
});

test("阶段详评学生版中间三块使用学生视角且避开家长称呼", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "数学",
      lessonNumber: 1,
      completedMinutes: 120,
      display: { classAccuracy: "90%" },
      exitAccuracy: 0.9,
    }),
    row({
      sourceRow: 5,
      subject: "物理",
      lessonNumber: 2,
      completedMinutes: 80,
      display: { classAccuracy: "-" },
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "detailed", 0, {
    detailedAudience: "student",
  });
  const fixedLines = feedback
    .split("\n")
    .filter((line) => /^[📚💡📝]/u.test(line));
  assert.equal(fixedLines.length, 3);
  assert.match(fixedLines.join("\n"), /你/);
  for (const line of fixedLines) {
    assert.doesNotMatch(line, /孩子|家长|您|烦请/);
  }
});

test("阶段详评课堂参与超过两类时只保留极端信息", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "生物",
      lessonNumber: 2,
      completedMinutes: 120,
      display: { classAccuracy: "92%" },
      exitAccuracy: 0.9,
    }),
    row({
      sourceRow: 5,
      subject: "语文",
      lessonNumber: 5,
      completedMinutes: 120,
      display: { classAccuracy: "70%" },
      exitAccuracy: 0.9,
    }),
    row({
      sourceRow: 6,
      subject: "政治",
      lessonNumber: 2,
      completedMinutes: 120,
      display: { classAccuracy: "50%" },
      exitAccuracy: 0.9,
    }),
    row({
      sourceRow: 7,
      subject: "化学",
      lessonNumber: 4,
      completedMinutes: 120,
      display: { classAccuracy: "-" },
      exitAccuracy: 0.9,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "detailed");
  const classroomLine = feedback
    .split("\n")
    .find((line) => line.startsWith("💡"));
  assert.ok(classroomLine);
  assert.match(classroomLine, /生物第 2 讲（正确率 92%）表现突出/);
  assert.match(classroomLine, /化学第 4 讲暂时没有课堂答题记录/);
  assert.doesNotMatch(classroomLine, /语文第 5 讲/);
  assert.doesNotMatch(classroomLine, /政治第 2 讲/);
});

test("阶段详评课后练习超过两类时只保留极端信息", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "语文",
      lessonNumber: 1,
      completedMinutes: 120,
      display: { classAccuracy: "90%" },
      exitAccuracy: 0.95,
    }),
    row({
      sourceRow: 5,
      subject: "历史",
      lessonNumber: 2,
      completedMinutes: 120,
      display: { classAccuracy: "90%" },
      exitAccuracy: 0.75,
    }),
    row({
      sourceRow: 6,
      subject: "化学",
      lessonNumber: 4,
      completedMinutes: 120,
      display: { classAccuracy: "90%" },
      exitAccuracy: 0.5,
    }),
    row({
      sourceRow: 7,
      subject: "英语",
      lessonNumber: 5,
      completedMinutes: 120,
      display: { classAccuracy: "90%" },
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "detailed");
  const practiceLine = feedback
    .split("\n")
    .find((line) => line.startsWith("📝"));
  assert.ok(practiceLine);
  assert.match(practiceLine, /语文第 1 讲（正确率 95%）表现突出/);
  assert.match(practiceLine, /英语第 5 讲出门测尚未完成/);
  assert.doesNotMatch(practiceLine, /历史第 2 讲/);
  assert.doesNotMatch(practiceLine, /化学第 4 讲/);
});

test("阶段详评支持学生版本开头和学生视角总结", () => {
  const analysis = analyzeStudentRows([
    row({
      studentName: "王振宇",
      completedMinutes: 120,
      display: { classAccuracy: "90%" },
      exitAccuracy: 0.9,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "detailed", 0, {
    detailedAudience: "student",
  });
  assert.match(
    feedback,
    /^暑假课程已经上了一段时间，让我们一起看看，你这阶段的学习表现！/,
  );
  assert.match(
    feedback,
    /✨ 学习总结：你这段时间整体学习状态积极，全勤表现值得肯定/,
  );
  assert.match(feedback, /稳步提升成绩💪/);
  assert.doesNotMatch(feedback, /振宇这阶段|说明孩子/);
});

test("阶段详评在完成但效果偏弱时使用第二版学习总结", () => {
  const analysis = analyzeStudentRows([
    row({
      studentName: "王振宇",
      completedMinutes: 80,
      display: { classAccuracy: "45%" },
      exitAccuracy: 0.5,
    }),
    row({
      sourceRow: 5,
      studentName: "王振宇",
      lessonNumber: 2,
      completedMinutes: 120,
      display: { classAccuracy: "55%" },
      exitAccuracy: 0.55,
    }),
  ]);
  assert.ok(analysis);
  const feedback = createParentFeedback(analysis, "detailed");
  assert.match(
    feedback,
    /振宇这阶段部分课程还需要补充观看，课堂答题和课后练习的正确率也有提升空间/,
  );
  assert.match(
    feedback,
    /建议接下来先把课程内容补完整，再结合错题订正梳理薄弱知识点/,
  );
});

test("科目画像同时统计平均出勤率、出门测正确率和综合分", () => {
  const analysis = analyzeStudentRows([
    row({ subject: "数学", attendanceMinutes: 100, completedMinutes: 120, exitAccuracy: 0.9 }),
    row({ sourceRow: 5, subject: "数学", attendanceMinutes: 80, replayMinutes: 10, completedMinutes: 108, exitAccuracy: 0.7 }),
    row({ sourceRow: 6, subject: "英语", attendanceMinutes: 40, completedMinutes: 48, exitAccuracy: 0.5 }),
  ]);
  assert.ok(analysis);
  const math = analysis.subjects.find((subject) => subject.subject === "数学");
  const english = analysis.subjects.find((subject) => subject.subject === "英语");
  assert.ok(math);
  assert.ok(english);
  assert.equal(math.rowCount, 2);
  assert.equal(math.completed, 2);
  assert.equal(Math.round((math.attendanceAverageRate ?? 0) * 100), 95);
  assert.equal(Math.round((math.exitAverageRate ?? 0) * 100), 80);
  assert.ok((math.score ?? 0) > (english.score ?? 0));
});

test("完课反馈按出门测正确率排序，未完成出门测不进入知识点排序", () => {
  const analysis = analyzeStudentRows([
    row({
      studentKey: "1001::李俊杰",
      studentName: "李俊杰",
      subject: "化学",
      lessonNumber: 1,
      lessonName: "01 【元素化合物】钠与氯气性质的分析",
      exitAccuracy: 0.6,
      display: { classAccuracy: "83.33%" },
    }),
    row({
      sourceRow: 5,
      studentKey: "1001::李俊杰",
      studentName: "李俊杰",
      subject: "化学",
      lessonNumber: 2,
      lessonName: "02 【离子反应】从离子角度重新认识酸碱盐",
      exitAccuracy: 1,
      display: { classAccuracy: "78.57%" },
    }),
    row({
      sourceRow: 6,
      studentKey: "1001::李俊杰",
      studentName: "李俊杰",
      subject: "化学",
      lessonNumber: 3,
      lessonName: "03 【离子反应】离子方程式的书写",
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
      display: { classAccuracy: "90%" },
    }),
  ]);
  assert.ok(analysis);
  const details = createCompletionFeedbackDetails(analysis, "化学");
  assert.equal(details.basis, "exit");
  assert.deepEqual(
    details.topics.map((topic) => topic.knowledgePoint),
    ["钠与氯气的性质"],
  );
  assert.match(details.feedback, /俊杰家长您好，这份是单独给孩子整理的化学出门测错题合集/);
  assert.match(details.feedback, /第1讲 钠与氯气的性质/);
  assert.match(details.feedback, /第1讲的错题量较大/);
  assert.match(details.feedback, /从作业和上课情况看，孩子需要重点复习的内容主要有/);
  assert.match(details.feedback, /钠与氯气的性质/);
  assert.match(details.feedback, /实验现象、反应条件和方程式/);
  assert.match(details.feedback, /注意不要只改答案哦，把推导过程也写出来/);
  assert.match(details.feedback, /21天打卡马上开始/);
  assert.doesNotMatch(details.feedback, /\[皱眉\]/);
  assert.doesNotMatch(details.feedback, /化学前期知识点比较碎/);
  assert.doesNotMatch(details.feedback, /离子方程式/);
});

test("完课反馈某科出门测全未提交时只输出异常", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "英语",
      lessonName: "01 【阅读基础】一个万能公式搞定长难句翻译",
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
      display: { classAccuracy: "90%" },
    }),
    row({
      sourceRow: 5,
      subject: "英语",
      lessonNumber: 2,
      lessonName: "02 【突破考试一】语法填空之必考语法点（进阶）",
      exitCompleted: false,
      exitScore: null,
      exitAccuracy: null,
      display: { classAccuracy: "95%" },
    }),
  ]);
  assert.ok(analysis);
  const details = createCompletionFeedbackDetails(analysis, "英语");
  assert.equal(details.basis, "abnormal");
  assert.equal(details.feedback, "异常");
});

test("完课反馈只有出门测低于70%时才提示错题量较大", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "数学",
      lessonNumber: 1,
      lessonName: "01 【集合】初识集合体系",
      exitAccuracy: 0.75,
    }),
    row({
      sourceRow: 5,
      subject: "数学",
      lessonNumber: 2,
      lessonName: "02 【集合】集合的关系与运算",
      exitAccuracy: 0.65,
    }),
  ]);
  assert.ok(analysis);
  const details = createCompletionFeedbackDetails(analysis, "数学");
  assert.match(details.feedback, /第1讲 集合基础体系/);
  assert.match(details.feedback, /第2讲 集合关系与运算/);
  assert.match(details.feedback, /第2讲的错题量较大/);
  assert.doesNotMatch(details.feedback, /第1、2讲的错题量较大/);
  assert.match(
    details.feedback,
    /注意不要只改答案哦，把推导过程也写出来，发给我检查！从现在开始养成整理错题的好习惯/,
  );
  assert.match(
    details.feedback,
    /对于出错很多的课次可以看下回放的讲解，有不懂随时找我～/,
  );
});

test("完课反馈出门测全满分时改用课堂参与正确率定位知识点", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "英语",
      lessonName: "01 【阅读基础】一个万能公式搞定长难句翻译",
      exitAccuracy: 1,
      display: { classAccuracy: "100%" },
    }),
    row({
      sourceRow: 5,
      subject: "英语",
      lessonNumber: 2,
      lessonName: "02 【语法衔接一】定语从句（初级）",
      exitAccuracy: 1,
      display: { classAccuracy: "70%" },
    }),
  ]);
  assert.ok(analysis);
  const details = createCompletionFeedbackDetails(analysis, "英语");
  assert.equal(details.basis, "classroom");
  assert.deepEqual(
    details.topics.map((topic) => topic.knowledgePoint),
    ["定语从句"],
  );
  assert.match(details.feedback, /孩子需要重点复习的内容主要有/);
  assert.match(details.feedback, /先圈先行词/);
});

test("完课反馈全满分时生成学科化优秀反馈", () => {
  const analysis = analyzeStudentRows([
    row({
      studentName: "王振宇",
      subject: "物理",
      lessonName: "01 【运动学基础】初识运动学",
      exitAccuracy: 1,
      display: { classAccuracy: "100%" },
    }),
  ]);
  assert.ok(analysis);
  const details = createCompletionFeedbackDetails(analysis, "物理");
  assert.equal(details.basis, "excellent");
  assert.match(details.feedback, /孩子这一科完成质量很高/);
  assert.match(details.feedback, /模型迁移/);
});

test("完课反馈只展示八门支持科目并收集未命中课次名称", () => {
  const analysis = analyzeStudentRows([
    row({
      subject: "地理",
      lessonName: "01 地球运动",
      exitAccuracy: 0.5,
    }),
    row({
      sourceRow: 5,
      subject: "历史",
      lessonName: "08 【新专题】暂未登记的新课次",
      exitAccuracy: 0.8,
    }),
  ]);
  assert.ok(analysis);
  assert.deepEqual(getCompletionFeedbackSubjects(analysis), ["历史"]);
  const details = createCompletionFeedbackDetails(analysis, "历史");
  assert.equal(details.unmatchedLessons.length, 1);
  assert.match(details.feedback, /暂未登记的新课次/);
  assert.match(details.feedback, /时间轴和历史阶段里看/);
});

test("完课反馈同一学生多科口语化开头按科目轮换且不重复", () => {
  const subjects = ["语文", "数学", "英语", "物理", "化学", "生物", "政治", "历史"];
  const lessonNames = {
    语文: "01 【小说主旨】看穿小说主旨",
    数学: "01 【集合】初识集合体系",
    英语: "01 【阅读基础】一个万能公式搞定长难句翻译",
    物理: "01 【运动学基础】初识运动学",
    化学: "01 【元素化合物】钠与氯气性质的分析",
    生物: "01 【细胞】细胞的多样性和统一性",
    政治: "01 【经济】社会再生产",
    历史: "01 【制度】早期政治制度",
  };
  const leads = [
    "这几块我建议稍微认真盯一下，不是说孩子完全不会，而是从数据看，做题时容易在细节和步骤上丢分。",
    "这部分不用急着往后赶，先把课上讲过的方法找回来，比盲目多刷几道题更管用。",
    "这几处可以先做一次小复盘，不用大动干戈，但错因和对应方法要弄清楚。",
    "这几块属于“课堂上可能听懂了，但一到题里就容易卡住”的内容，建议趁现在还没隔太久，赶紧回头补一下。",
    "这里不需要太紧张，但也别轻轻放过。先把对应课程片段回看一遍，再看错题具体卡在哪一步，会更有效。",
    "这几处后面还会继续用到，所以现在补一下很划算；不要等新内容上来以后，旧问题又一起冒出来。",
    "我建议孩子这两天专门抽一点时间过这几块，先求弄明白，不用一上来就追求做很多题。",
    "从这次反馈看，问题不是不能补，关键是别停在“我看懂了答案”这一步，要把错题重新落到纸面上。",
  ];
  const analysis = analyzeStudentRows(
    subjects.map((subject, index) =>
      row({
        sourceRow: index + 4,
        studentKey: "1008::王振宇",
        studentId: "1008",
        studentName: "王振宇",
        subject,
        lessonNumber: 1,
        lessonName: lessonNames[subject],
        exitAccuracy: 0.5,
      }),
    ),
  );
  assert.ok(analysis);
  const usedLeads = subjects.map((subject) => {
    const details = createCompletionFeedbackDetails(analysis, subject);
    assert.doesNotMatch(details.feedback, /近期的小重点/);
    const matchedLead = leads.find((lead) => details.feedback.includes(lead));
    assert.ok(matchedLead, `${subject} should use a known lead`);
    return matchedLead;
  });

  assert.equal(new Set(usedLeads).size, subjects.length);
});

test("中文称呼兼容双字姓名和复姓", () => {
  assert.equal(friendlyName("团团"), "团团");
  assert.equal(friendlyName("吴可飞"), "可飞");
  assert.equal(friendlyName("欧阳夏雨"), "夏雨");
});
