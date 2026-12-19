const fs = require("fs");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..");
const { parseLearningFeedbackArrayBuffer } = require(path.join(
  projectRoot,
  ".test-build/learning-feedback/parser.js",
));
const {
  adaptiveSelectionForStudent,
  rowsForStudent,
  analyzeStudentRows,
  createParentFeedback,
} = require(path.join(projectRoot, ".test-build/learning-feedback/analysis.js"));

const workbookPath =
  process.argv[2] ||
  "C:/Users/PC/Desktop/湖北贵州高一同步课学员单讲次汇总学情.xlsx";
const outputDir =
  process.argv[3] || path.join(projectRoot, "outputs/forward-feedback-pack");

const targets = [
  { name: "宋易辰", note: "都没上", status: "需发送" },
  { name: "邵子", note: "疑似名字不对", status: "需核对身份" },
  { name: "洋镒", note: "备注可能有问题，我暂时先不发", status: "暂缓发送" },
  { name: "牟浩宇", note: "都没上", status: "需发送" },
  { name: "杨敬尧", note: "都没上", status: "需发送" },
  { name: "杨迪周", note: "都没上", status: "需发送" },
  { name: "可莉", note: "微信找不到学生", status: "需核对身份" },
  { name: "陈玺霏", note: "全没上", status: "需发送" },
  { name: "盐小宝4478", note: "不知道是谁", status: "需核对身份" },
  { name: "添添", note: "不知道是谁", status: "需核对身份" },
  { name: "朱芷谊", note: "全没上", status: "需发送" },
  { name: "成成", note: "不知道是谁", status: "需核对身份" },
  { name: "王子轩", note: "准备发的时候发现你正在和家长沟通", status: "暂缓发送" },
  { name: "左可诺", note: "微信没找到", status: "需核对身份" },
  { name: "王文博", note: "没找到", status: "需核对身份" },
  { name: "逍暮雨", note: "没找到", status: "需核对身份" },
];

function toArrayBuffer(buffer) {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

function findStudent(students, targetName) {
  const exact = students.filter((student) => student.name === targetName);
  if (exact.length) return exact[0];

  const fuzzy = students.filter(
    (student) => student.name.includes(targetName) || targetName.includes(student.name),
  );
  return fuzzy[0] ?? null;
}

function summarizeAnalysis(analysis) {
  return {
    attendance: analysis.attendance,
    practice: analysis.practice,
    subjects: analysis.subjects,
  };
}

(async () => {
  if (!fs.existsSync(workbookPath)) {
    throw new Error(`找不到 Excel 文件：${workbookPath}`);
  }
  fs.mkdirSync(outputDir, { recursive: true });

  const workbookBuffer = fs.readFileSync(workbookPath);
  const parsed = await parseLearningFeedbackArrayBuffer(
    toArrayBuffer(workbookBuffer),
    path.basename(workbookPath),
  );

  const entries = targets.map((target, index) => {
    const student = findStudent(parsed.students, target.name);
    if (!student) {
      return {
        index: index + 1,
        requestedName: target.name,
        note: target.note,
        status: "未匹配到Excel学生",
        matched: false,
        feedback:
          "【待确认】这位学生暂未在本次学情表中匹配到记录，建议先核对姓名或备注后再发送反馈。",
        rows: [],
      };
    }

    const selection = adaptiveSelectionForStudent(parsed.rows, student.key);
    const selectedRows = selection
      ? rowsForStudent(parsed.rows, student.key, selection)
      : parsed.rows.filter((row) => row.studentKey === student.key);
    const analysis = analyzeStudentRows(selectedRows, {
      lessonStart: selection?.start,
    });

    if (!analysis) {
      return {
        index: index + 1,
        requestedName: target.name,
        note: target.note,
        status: target.status,
        matched: true,
        student,
        feedback:
          "【待确认】已匹配到学生，但当前范围内没有可分析的课程记录，请先核对Excel数据。",
        rows: [],
      };
    }

    return {
      index: index + 1,
      requestedName: target.name,
      note: target.note,
      status: target.status,
      matched: true,
      student,
      selection: {
        start: analysis.lessonStart,
        end: analysis.lessonEnd,
      },
      analysis: summarizeAnalysis(analysis),
      feedback: createParentFeedback(analysis, "template"),
      rows: analysis.rows,
    };
  });

  const payload = {
    createdAt: new Date().toISOString(),
    workbookPath,
    workbookFileName: path.basename(workbookPath),
    sheetName: parsed.sheetName,
    sourceTitle: parsed.sourceTitle,
    stats: {
      students: parsed.students.length,
      rows: parsed.rows.length,
      lessonNumbers: parsed.lessonNumbers,
    },
    entries,
  };

  const jsonPath = path.join(outputDir, "feedback-pack-data.json");
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(jsonPath);
})();
