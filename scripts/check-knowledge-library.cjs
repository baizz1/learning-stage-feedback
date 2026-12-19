// 检查 src/data/knowledge-library 素材库：
// 1. 字段完整、id 不重复、引用的资料来源都存在
// 2. 旧映射表（analysis.ts 中的 COMPLETION_KNOWLEDGE_RULES）能匹配的课次，新素材库也都能匹配
// 3. 可选：传入课次名称做试匹配
//    node scripts/check-knowledge-library.cjs 数学 "02 集合间的关系与运算"
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const libDir = path.join(root, "src/data/knowledge-library");
const SUBJECT_FILES = {
  语文: "chinese.json",
  数学: "math.json",
  英语: "english.json",
  物理: "physics.json",
  化学: "chemistry.json",
  生物: "biology.json",
  政治: "politics.json",
  历史: "history.json",
};
const STAGES = new Set(["初高衔接", "高一上", "高一下", "题型方法"]);

// 与 analysis.ts 中 normalizeKnowledgeKey 保持一致
function normalize(value) {
  return String(value)
    .trim()
    .replace(/^补\s*/, "")
    .replace(/\s+/g, "")
    .replace(/[【】（）()，、。；：:·\-—]/g, "")
    .toLowerCase();
}

/** 在一个学科内找最匹配的条目：关键词组全部命中，按命中字数最多者优先。 */
function matchEntry(entries, lessonName) {
  const lesson = normalize(lessonName);
  let best = null;
  for (const entry of entries) {
    for (const group of entry.keywords) {
      if (!group.every((keyword) => lesson.includes(normalize(keyword)))) continue;
      const score = group.reduce((sum, keyword) => sum + normalize(keyword).length, 0);
      if (!best || score > best.score) best = { entry, score };
    }
  }
  return best?.entry ?? null;
}

const errors = [];
const sources = JSON.parse(fs.readFileSync(path.join(libDir, "sources.json"), "utf8")).sources;
const library = {};
const ids = new Set();

for (const [subject, file] of Object.entries(SUBJECT_FILES)) {
  const data = JSON.parse(fs.readFileSync(path.join(libDir, file), "utf8"));
  if (data.subject !== subject) errors.push(`${file}: subject 应为 ${subject}`);
  library[subject] = data.entries;
  for (const entry of data.entries) {
    const where = `${file} ${entry.id || "(无 id)"}`;
    if (!entry.id || ids.has(entry.id)) errors.push(`${where}: id 缺失或重复`);
    ids.add(entry.id);
    if (!STAGES.has(entry.stage)) errors.push(`${where}: stage 不合法`);
    for (const field of ["chapter", "knowledgePoint", "summary"]) {
      if (typeof entry[field] !== "string" || !entry[field].trim()) errors.push(`${where}: ${field} 为空`);
    }
    if (!Array.isArray(entry.keywords) || !entry.keywords.length ||
        entry.keywords.some((g) => !Array.isArray(g) || !g.length || g.some((k) => typeof k !== "string" || !k.trim()))) {
      errors.push(`${where}: keywords 必须是非空的二维字符串数组`);
    }
    for (const field of ["commonMistakes", "studyAdvice"]) {
      if (!Array.isArray(entry[field]) || !entry[field].length) errors.push(`${where}: ${field} 至少一条`);
    }
    for (const id of entry.sources || []) {
      if (!sources[id]) errors.push(`${where}: 未知资料来源 ${id}`);
    }
  }
}

const [, , cliSubject, ...cliLessons] = process.argv;
if (cliSubject) {
  for (const lesson of cliLessons) {
    const hit = matchEntry(library[cliSubject] || [], lesson);
    console.log(`${cliSubject} | ${lesson} → ${hit ? `${hit.id} ${hit.knowledgePoint}` : "未匹配"}`);
  }
  process.exit(0);
}

// 回归检查：旧映射表的每条规则，用其关键词拼成的课次名在新库中必须能匹配
const analysis = fs.readFileSync(path.join(root, "src/lib/learning-feedback/analysis.ts"), "utf8");
const ruleRe = /subject: "([^"]+)",\s*keywords: \[([^\]]*)\],\s*knowledgePoint: "([^"]*)"/g;
let legacyCount = 0;
const legacyRows = [];
for (const m of analysis.matchAll(ruleRe)) {
  const [, subject, rawKeywords, oldPoint] = m;
  const keywords = [...rawKeywords.matchAll(/"([^"]+)"/g)].map((k) => k[1]);
  const lesson = keywords.join("");
  const hit = matchEntry(library[subject] || [], lesson);
  legacyCount += 1;
  legacyRows.push(`  ${subject} | 旧:${oldPoint} → 新:${hit ? hit.knowledgePoint : "❌ 未匹配"}`);
  if (!hit) errors.push(`回归: ${subject}「${oldPoint}」(${keywords.join("+")}) 在新素材库中未匹配`);
}

console.log("素材库统计：");
for (const [subject, entries] of Object.entries(library)) {
  console.log(`  ${subject} ${entries.length} 条`);
}
console.log(`  合计 ${Object.values(library).reduce((s, e) => s + e.length, 0)} 条，资料来源 ${Object.keys(sources).length} 个`);
console.log(`\n旧映射表回归（${legacyCount} 条）：`);
console.log(legacyRows.join("\n"));

if (errors.length) {
  console.error(`\n发现 ${errors.length} 个问题：`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("\n检查通过。");
