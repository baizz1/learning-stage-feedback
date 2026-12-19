// 数据库、账号、评语库（各用各的）、存档和差异化历史
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xq-test-"));
process.env.DATA_DIR = dir;
process.env.ADMIN_USER = "boss";
process.env.ADMIN_PASSWORD = "boss-pass-1";
delete process.env.ACCESS_USER;
delete process.env.ACCESS_PASSWORD;
// 旧版本的评语库，第一次建管理员时应归到管理员名下
fs.writeFileSync(
  path.join(dir, "app-data.json"),
  JSON.stringify({ version: 2, savedComments: [{ id: "x", title: "旧的", text: "{{name}}家长您好，课都看完了。", signatureKey: "all|steady", signatureLabel: "旧", purpose: "", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", useCount: 2, lastUsedAt: null }] }),
);

const build = path.join(__dirname, "..", ".test-build");
const auth = require(path.join(build, "lib/server/auth.js"));
const comments = require(path.join(build, "lib/server/comments.js"));
const archive = require(path.join(build, "lib/server/archive.js"));
const db = require(path.join(build, "lib/server/db.js"));
const sim = require(path.join(build, "lib/comment-studio/similarity.js"));

test.after(() => {
  db.closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("密码加盐哈希，能验证、不能反推", () => {
  const h1 = auth.hashPassword("abc123");
  const h2 = auth.hashPassword("abc123");
  assert.notEqual(h1, h2);
  assert.ok(!h1.includes("abc123"));
  assert.ok(auth.verifyPassword("abc123", h1));
  assert.ok(!auth.verifyPassword("abc124", h1));
});

test("第一次登录时建管理员，并迁移旧评语库", () => {
  const { token, user } = auth.login("boss", "boss-pass-1", "1.1.1.1");
  assert.equal(user.role, "admin");
  assert.equal(auth.userFromToken(token).id, user.id);
  assert.equal(comments.listComments(user.id).length, 1);
  assert.ok(!fs.existsSync(path.join(dir, "app-data.json")));
  auth.logout(token);
  assert.equal(auth.userFromToken(token), null);
});

test("密码错 5 次会锁住", () => {
  for (let i = 0; i < 5; i += 1) assert.throws(() => auth.login("boss", "wrong", "2.2.2.2"), /不对/);
  assert.throws(() => auth.login("boss", "boss-pass-1", "2.2.2.2"), /5 分钟/);
});

test("管理员开账号；停用后不能登录、原来的登录失效", () => {
  const admin = auth.listUsers().find((u) => u.role === "admin");
  const t = auth.createUser({ username: "wang", displayName: "王老师", password: "123456" });
  assert.throws(() => auth.createUser({ username: "WANG", displayName: "", password: "123456" }), /有人用/);
  assert.throws(() => auth.createUser({ username: "li", displayName: "", password: "123" }), /6 位/);
  const { token } = auth.login("wang", "123456", "3.3.3.3");
  auth.updateUser(admin, t.id, { disabled: true });
  assert.equal(auth.userFromToken(token), null);
  assert.throws(() => auth.login("wang", "123456", "3.3.3.3"), /停用/);
  assert.throws(() => auth.updateUser(admin, admin.id, { disabled: true }), /自己/);
  auth.updateUser(admin, t.id, { disabled: false, password: "654321" });
  assert.ok(auth.login("wang", "654321", "3.3.3.3").token);
});

test("评语库各用各的", () => {
  const [admin, wang] = auth.listUsers();
  const c = comments.createComment(wang.id, { text: "{{name}}家长您好，这阶段课都看完了。", signatureKey: "all|steady" });
  assert.equal(comments.listComments(wang.id).length, 1);
  assert.ok(!comments.listComments(admin.id).some((x) => x.id === c.id));
  assert.equal(comments.updateComment(admin.id, c.id, { title: "偷改" }), null);
  assert.equal(comments.deleteComment(admin.id, c.id), false);
  assert.equal(comments.updateComment(wang.id, c.id, { markUsed: true }).useCount, 1);
});

test("存档：去掉姓名、同一次覆盖、历史按最近排序、老师之间隔离", () => {
  const [admin, wang] = auth.listUsers();
  const key = "1001::王语晴";
  const b1 = archive.createBatch(wang.id, { fileName: "10月.xlsx", purpose: "阶段学习反馈", studentCount: 30 });
  archive.recordSend(wang.id, { batchId: b1, studentKey: key, studentName: "王语晴", signatureKey: "all|steady", text: "语晴家长您好，王语晴这阶段课都看完了[强]", template: null });
  archive.recordSend(wang.id, { batchId: b1, studentKey: key, studentName: "王语晴", signatureKey: "all|steady", text: "语晴家长您好，改过一次。", template: null });
  assert.equal(archive.listSends(wang.id, b1).length, 1);
  const b2 = archive.createBatch(wang.id, { fileName: "11月.xlsx" });
  archive.recordSend(wang.id, { batchId: b2, studentKey: key, studentName: "王语晴", signatureKey: "all|weak1", text: "x", template: "{{name}}家长您好，这次先补一讲。" });

  const h = archive.studentHistory(wang.id, [key, "nobody"]);
  assert.equal(h[key].length, 2);
  assert.equal(h.nobody, undefined);
  assert.equal(h[key][1].template, "{{name}}家长您好，改过一次。");
  assert.ok(!h[key].some((e) => e.template.includes("语晴")));
  assert.equal(archive.studentHistory(wang.id, [key], { excludeBatchId: b2 })[key].length, 1);
  assert.deepEqual(archive.studentHistory(admin.id, [key]), {});
  assert.throws(() => archive.recordSend(admin.id, { batchId: b1, studentKey: key, studentName: "王语晴", signatureKey: "all|steady", text: "x" }), /不在了/);

  assert.equal(archive.recentTemplatesFor(wang.id, [key], 1).length, 1);
  assert.equal(archive.searchStudentSends(wang.id, "语晴").length, 2);
  assert.equal(archive.searchStudentSends(admin.id, "语晴").length, 0);
  assert.equal(archive.listBatches(wang.id)[0].sentCount, 1);
  assert.ok(archive.deleteBatch(wang.id, b1));
  assert.equal(archive.studentHistory(wang.id, [key])[key].length, 1);
});

test("去姓名：全名、名字、复姓都换掉", () => {
  assert.equal(archive.stripNames("王语晴家长您好，语晴这周…", ["王语晴"]), "{{name}}家长您好，{{name}}这周…");
  assert.equal(archive.stripNames("欧阳子轩最近", ["欧阳子轩"]), "{{name}}最近");
});

test("相似度：一样的很像，换了说法的不像；开头结尾一样会被指出", () => {
  const old = "{{name}}家长您好，课都看完了，出门测也交上来了，这一步做得好[强]这周先补{{weak1.subject}}，有不懂的让孩子直接问我[握手]";
  assert.ok(sim.similarity(old, old) > 0.99);
  const fresh = "{{name}}家长您好，这周请您帮忙盯一下{{weak1.subject}}的回放，看完把出门测做了[加油]前面几讲完成得挺扎实[强]哪里卡住了随时来找我";
  assert.ok(sim.similarity(old, fresh) < sim.TOO_SIMILAR);
  assert.deepEqual(sim.repetitionIssues(fresh, [old]), []);
  const sameEnd = "{{name}}家长您好，这周请您帮忙盯一下回放，看完把出门测做了，有不懂的让孩子直接问我[握手]";
  assert.ok(sim.repetitionIssues(sameEnd, [old]).some((i) => i.includes("最后一句")));
  const sameOpen = "{{name}}家长您好，课都看完了，这周请您提醒孩子做出门测，哪里卡住了随时来找我";
  assert.ok(sim.repetitionIssues(sameOpen, [old]).some((i) => i.includes("第一句")));
  assert.ok(sim.isFresh(fresh, [old]));
  assert.ok(!sim.isFresh(old, [old]));
});

const plans = require(path.join(build, "lib/comment-studio/plans.js"));

test("写法：优先挑最近没用过的，几条各不相同", () => {
  const used = [
    { open: "praise", end: "ask", ask: "mafan", method: "redo" },
    { open: "praise", end: "ask", ask: "mafan", method: "redo" },
  ];
  const picked = plans.pickPlans(3, used, () => 0.5);
  assert.equal(new Set(picked.map((p) => p.end)).size, 3);
  assert.ok(picked.every((p) => p.end !== "ask" && p.open !== "praise"));
  // 请家长的说法只有 3 种（麻烦您 / 您有空时 / 不请），前两条先用最近没用过的
  assert.ok(picked.slice(0, 2).every((p) => p.ask !== "mafan"));
  assert.ok(picked.every((p) => !(p.end === "parent" && p.ask === "none")));
  assert.ok(plans.isPlan(picked[0]));
  assert.ok(!plans.isPlan({ open: "x", end: "ask", ask: "qing", method: "redo" }));
});

test("写法：要求不用“问我”收尾时会被指出", () => {
  const plan = { open: "issue", end: "next", ask: "mafan", method: "redo" };
  assert.equal(plans.planIssues("……这周先补第一讲[加油]有哪一步拿不准，可以来问我[握手]", plan).length, 1);
  assert.equal(plans.planIssues("……这周先从最早落下的那讲开始补[加油]", plan).length, 0);
  assert.equal(plans.planIssues("……有不懂的问我", { ...plan, end: "ask" }).length, 0);
});

test("说法重复：连续 7 个字以上和上次一样会被指出", () => {
  const old = "{{name}}家长您好，麻烦您提醒孩子，同一科先补前面的课，看完把对应的出门测做完交上[加油]";
  const issues = sim.phraseIssues("{{name}}家长您好，这周麻烦您提醒孩子补课[加油]", [old]);
  assert.ok(issues.some((i) => i.includes("麻烦您提醒孩子")));
  assert.deepEqual(sim.phraseIssues("{{name}}家长您好，请您这周帮孩子排个补课顺序[握手]", [old]), []);
});

const prompt = require(path.join(build, "lib/comment-studio/prompt.js"));

test("老师的意见优先级最高：系统规则里写明，且放在消息最后", () => {
  const req = {
    signatureKey: "all|weak1",
    groupSize: 3,
    purpose: "阶段学习反馈",
    advice: "期中前提醒抓紧补课",
    feedback: "结尾都写有不懂的问我；再短一点",
    length: "medium",
    factsText: "示例",
    sampleValues: { name: "某某" },
    members: [{ name: "某某" }],
    forbiddenTerms: [],
    plans: plans.pickPlans(3, [], () => 0.5),
  };
  const [system, user] = prompt.buildGenerateMessages(req);
  assert.match(system.content, /老师的意见最优先/);
  assert.match(system.content, /冲突时，一律按老师说的写/);
  const tail = user.content.slice(-200);
  assert.match(tail, /老师的意见（最优先/);
  assert.match(tail, /结尾都写有不懂的问我/);
  assert.ok(user.content.indexOf("【老师的整体要求") > user.content.indexOf("【要求】"), "整体要求放在写法要求之后");
  const repair = prompt.buildRepairMessages(req, [{ text: "x", issues: ["y"], plan: req.plans[0] }]);
  assert.match(repair.at(-1).content, /以老师的意见为准/);
});

const tr = require(path.join(build, "lib/comment-studio/teacher-rules.js"));

test("老师点名要加的句子：认得出位置，没写的程序补上", () => {
  const rules = tr.extractRules("", "在第一句之前统一加上，“经过这么长时间的学习”");
  assert.deepEqual(rules, [{ position: "start", phrase: "经过这么长时间的学习" }]);
  const t = "{{name}}家长您好，这阶段的课都看完了[强]有不懂的让孩子问我。";
  assert.equal(tr.ruleIssues(t, rules).length, 1);
  const fixed = tr.applyRules(t, rules);
  assert.equal(fixed, "{{name}}家长您好，经过这么长时间的学习，这阶段的课都看完了[强]有不懂的让孩子问我。");
  assert.equal(tr.ruleIssues(fixed, rules).length, 0);
  assert.equal(tr.applyRules(fixed, rules), fixed, "已经有了就不再加");

  const more = tr.extractRules("结尾统一写“有不懂的地方让孩子问我”；不要写“辛苦了”", "开头加上新学期好");
  assert.deepEqual(more, [
    { position: "end", phrase: "有不懂的地方让孩子问我" },
    { position: "forbid", phrase: "辛苦了" },
    { position: "start", phrase: "新学期好" },
  ]);
  const ended = tr.applyRules("{{name}}家长您好，课都看完了[强]", more);
  assert.equal(ended, "{{name}}家长您好，新学期好，课都看完了[强]有不懂的地方让孩子问我。");
  assert.equal(tr.ruleIssues("家长您好，辛苦了。", more.slice(1, 2)).length, 1);
  assert.deepEqual(tr.extractRules("这期出门测偏难，70% 以上就算不错"), [], "普通建议不算硬性要求");
});

test("开头先交代这是什么反馈：没有会被指出；这句每次一样不算重复", () => {
  const st = require(path.join(build, "lib/comment-studio/style.js"));
  assert.deepEqual(st.openingIssues("{{name}}家长您好，跟您说一下{{name}}这阶段的学习情况。课都看完了[强]"), []);
  assert.deepEqual(st.openingIssues("{{name}}家长您好，这是{{name}}这阶段的学习反馈。课都看完了[强]"), []);
  assert.deepEqual(st.openingIssues("{{name}}家长您好，经过这么长时间的学习，这是{{name}}这阶段的学习反馈。"), []);
  assert.match(st.openingIssues("{{name}}家长您好，课都看完了，这点很好[强]这周补上[加油]").join(""), /这是什么反馈/);
  const intro = "{{name}}家长您好，跟您说一下{{name}}这阶段的学习情况。";
  const a = intro + "课都看完了，出门测也交上来了，这一步做得好[强]这周先补{{weak1.subject}}，有不懂的让孩子直接问我[握手]";
  const b = intro + "这周请您帮忙盯一下{{weak1.subject}}的回放，看完把出门测做了[加油]前面几讲完成得挺好[强]哪里卡住了随时来找我";
  assert.ok(!sim.repetitionIssues(b, [a]).some((i) => i.includes("第一句")), "开场白一样不算开头重复");
  assert.deepEqual(sim.phraseIssues(b, [a]), []);
  const c = intro + "课都看完了，这周请您提醒孩子做出门测，哪里卡住了随时来找我";
  assert.ok(sim.repetitionIssues(c, [a]).some((i) => i.includes("第一句")), "开场白后面那句一样仍要指出");
});

test("夸奖、鼓励的表情后面可以加“！”，句号、逗号仍然不行", () => {
  const st = require(path.join(build, "lib/comment-studio/style.js"));
  const ok = "{{name}}家长您好，跟您说说{{name}}这阶段的学习情况。课一讲都没落下，所以复习时不用再腾时间补课，值得鼓励[强][强]！不过这讲值得先看看[加油]！您有空时提醒孩子一声[握手]";
  assert.deepEqual(st.styleIssues(ok, { emoji: true }), []);
  assert.deepEqual(st.openingIssues(ok), []);
  assert.match(st.styleIssues("{{name}}家长您好，值得鼓励[强]。不过这讲先看看[加油]", { emoji: true }).join(""), /紧贴/);
});
