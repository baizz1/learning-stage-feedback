// 用大模型把素材库里的“常见错误 / 学习建议”改写成家长能看懂的短句（家长版），
// 写回各学科 JSON 的 parentMistakes / parentAdvice 字段。原文保留不动。
//
//   node scripts/generate-parent-materials.cjs            # 只补没有家长版的条目
//   node scripts/generate-parent-materials.cjs --force    # 全部重写
//   node scripts/generate-parent-materials.cjs 数学 物理   # 只处理指定学科
//
// 读取 .env.local 中的 LLM_BASE_URL / LLM_API_KEY / LLM_MODEL。
// 素材库不含任何学生信息，只发送素材本身。
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
loadEnvFile(path.join(root, ".env.local"));
loadEnvFile(path.join(root, ".env"));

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
const MAX_LEN = 36;
const BAD_CHARS = /[（）()［］[\]{}|=<>≤≥²³√∠∅∈∪∩⊆①②③“”"]/;

const args = process.argv.slice(2);
const force = args.includes("--force");
const onlySubjects = args.filter((a) => !a.startsWith("--"));

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function chat(messages, attempt = 1) {
  try {
    return await chatOnce(messages);
  } catch (error) {
    if (attempt >= 3) throw error;
    console.log(`  调用失败（${error.message.slice(0, 60)}），${attempt * 5} 秒后重试`);
    await new Promise((r) => setTimeout(r, attempt * 5000));
    return chat(messages, attempt + 1);
  }
}

async function chatOnce(messages) {
  const base = (process.env.LLM_BASE_URL || "").replace(/\/+$/, "");
  const key = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL || "gpt-6.2-sol";
  if (!base || !key) throw new Error("缺少 LLM_BASE_URL 或 LLM_API_KEY（写在 .env.local 里）");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages, response_format: { type: "json_object" } }),
    signal: AbortSignal.timeout(240_000),
  });
  if (!res.ok) throw new Error(`模型接口返回 ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

function problems(entry, out) {
  const issues = [];
  if (!out) return ["缺少输出"];
  for (const [field, src] of [["parentMistakes", entry.commonMistakes], ["parentAdvice", entry.studyAdvice]]) {
    const list = out[field];
    if (!Array.isArray(list) || list.length !== src.length) {
      issues.push(`${field} 条数应为 ${src.length}`);
      continue;
    }
    list.forEach((s, i) => {
      if (typeof s !== "string" || !s.trim()) issues.push(`${field}[${i}] 为空`);
      else if ([...s].length > MAX_LEN) issues.push(`${field}[${i}] 超过 ${MAX_LEN} 字`);
      else if (BAD_CHARS.test(s)) issues.push(`${field}[${i}] 含括号、引号或公式符号`);
      else if (/[。！？.!?；;]$/.test(s)) issues.push(`${field}[${i}] 不要以标点结尾`);
    });
  }
  return issues;
}

const SYSTEM = `你是高中辅导老师，要把学科素材改写成“发给家长的评语”里能直接用的短句。
要求：
- parentMistakes：每条对应一条原“常见错误”，写成名词性短语，能接在“这一讲常见的问题是”后面读通，例如“受力分析时漏掉摩擦力”。
- parentAdvice：每条对应一条原“学习建议”，写成动宾短语，能接在“建议孩子”后面读通，例如“做题前先单独画一张受力图”。
- 每条不超过 ${MAX_LEN} 个汉字；不用括号、引号、公式、数学符号、英文缩写和专业代号；不以标点结尾。
- 意思要忠于原文，用家长能看懂的话，不夸大，不加新知识点。
- 条数和顺序必须与原文一一对应。
只输出 JSON：{"entries":[{"id":"...","parentMistakes":["..."],"parentAdvice":["..."]}]}`;

async function rewrite(subject, entries) {
  const payload = entries.map((e) => ({
    id: e.id,
    knowledgePoint: e.knowledgePoint,
    commonMistakes: e.commonMistakes,
    studyAdvice: e.studyAdvice,
  }));
  let pending = entries;
  const result = new Map();
  for (let round = 1; round <= 3 && pending.length; round += 1) {
    const feedback = round === 1 ? "" : `\n上一轮这些条目不合格，请重写：\n${pending.map((e) => `${e.id}: ${problems(e, result.get(e.id)).join("；")}`).join("\n")}`;
    const data = await chat([
      { role: "system", content: SYSTEM },
      { role: "user", content: `学科：${subject}\n${JSON.stringify(payload.filter((p) => pending.some((e) => e.id === p.id)))}${feedback}` },
    ]);
    for (const out of data.entries || []) result.set(out.id, out);
    pending = pending.filter((e) => problems(e, result.get(e.id)).length);
    console.log(`  ${subject} 第 ${round} 轮：${entries.length - pending.length}/${entries.length} 条合格`);
  }
  return { result, failed: pending };
}

(async () => {
  for (const [subject, file] of Object.entries(SUBJECT_FILES)) {
    if (onlySubjects.length && !onlySubjects.includes(subject)) continue;
    const p = path.join(libDir, file);
    const data = JSON.parse(fs.readFileSync(p, "utf8"));
    const todo = data.entries.filter((e) => force || !e.parentMistakes || !e.parentAdvice);
    if (!todo.length) {
      console.log(`${subject}：已全部有家长版，跳过`);
      continue;
    }
    console.log(`${subject}：改写 ${todo.length} 条`);
    // 分小批发送：单次请求过大时中转站容易超时
    const result = new Map();
    const failed = [];
    for (let i = 0; i < todo.length; i += 3) {
      const part = await rewrite(subject, todo.slice(i, i + 3));
      for (const [id, out] of part.result) result.set(id, out);
      failed.push(...part.failed);
    }
    for (const entry of data.entries) {
      const out = result.get(entry.id);
      if (out && !failed.includes(entry)) {
        entry.parentMistakes = out.parentMistakes.map((s) => s.trim());
        entry.parentAdvice = out.parentAdvice.map((s) => s.trim());
      }
    }
    fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
    if (failed.length) console.log(`  ⚠ 未通过：${failed.map((e) => e.id).join("、")}（可重新运行补齐）`);
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
