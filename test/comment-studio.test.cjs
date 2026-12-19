const test = require("node:test");
const assert = require("node:assert/strict");

const facts = require("../.test-build/lib/comment-studio/facts.js");
const slots = require("../.test-build/lib/comment-studio/slots.js");
const template = require("../.test-build/lib/comment-studio/template.js");
const workspace = require("../.test-build/lib/comment-studio/workspace.js");
const aiInput = require("../.test-build/lib/comment-studio/ai-input.js");

const LESSONS = [
  [1, "数学", "第1讲 集合与常用逻辑用语"],
  [2, "物理", "第2讲 运动学基础"],
  [3, "数学", "第3讲 不等式"],
  [4, "物理", "第4讲 牛顿运动定律"],
];

function row(student, lessonNumber, subject, lessonName, { minutes = 100, acc = 0.8, exit = true } = {}) {
  return {
    sourceRow: lessonNumber,
    studentKey: `${student.id}::${student.name}`,
    studentId: student.id,
    studentName: student.name,
    lessonNumber,
    lessonName,
    subject,
    tutor: "刘老师",
    attendanceMinutes: minutes,
    replayMinutes: 0,
    completedMinutes: minutes,
    exitScore: exit && acc !== null ? acc * 100 : null,
    exitTotal: exit ? 100 : null,
    exitAccuracy: exit ? acc : null,
    exitConfigured: true,
    exitCompleted: exit && acc !== null,
    display: {},
  };
}

/** 生成一个班：每个学生 4 讲，可以单独指定某一讲的情况 */
function classRows(students) {
  return students.flatMap((s) =>
    LESSONS.map(([n, subject, name]) => row(s, n, subject, name, (s.lessons ?? {})[n] ?? { acc: s.acc ?? 0.8 })),
  );
}

const students = [
  { id: "1", name: "张小明", acc: 0.95 },
  { id: "2", name: "李小红", acc: 0.8 },
  { id: "3", name: "王小刚", acc: 0.8 },
  { id: "4", name: "赵小雨", acc: 0.8, lessons: { 2: { acc: 0.3 }, 4: { acc: 0.35 } } },
  { id: "5", name: "钱小多", acc: 0.8, lessons: { 3: { minutes: 0, exit: false } } },
  { id: "6", name: "孙小乐", acc: 0.8, lessons: { 1: { minutes: 0, exit: false }, 2: { minutes: 0, exit: false }, 3: { minutes: 0, exit: false } } },
];

function setup(overrides = {}) {
  const all = facts.buildAllStudentFacts(classRows(students));
  const views = workspace.buildStudentViews(all, overrides);
  return { all, views, byName: Object.fromEntries(views.map((v) => [v.facts.studentName, v])) };
}

test("按情况分组：看课、出门测和薄弱科目决定学生属于哪一类", () => {
  const { byName } = setup();
  assert.equal(byName["张小明"].key, "all|strong");
  assert.equal(byName["李小红"].signature.watch, "all");
  assert.equal(byName["赵小雨"].signature.perf, "weak1");
  assert.deepEqual(byName["赵小雨"].weak.map((s) => s.subject), ["物理"]);
  assert.equal(byName["钱小多"].signature.watch, "some");
  assert.equal(byName["孙小乐"].key, "none|-");
});

test("老师改薄弱科目后，学生会换到对应的组", () => {
  const { byName } = setup({ "4::赵小雨": [] });
  assert.equal(byName["赵小雨"].weak.length, 0);
  assert.notEqual(byName["赵小雨"].signature.perf, "weak1");
});

test("模板代入学生数据，可省略片段在缺数据时整句去掉", () => {
  const { byName } = setup();
  const tpl = "{{name}}这阶段学了{{lessonRange}}。[[还有{{exitMissingCount}}次出门测没交，记得补上。]]继续保持。";
  const full = template.renderTemplate(tpl, byName["李小红"].values);
  assert.equal(full.ok, true);
  assert.match(full.text, /^小红这阶段学了第1—4讲。继续保持。$/);
  const missing = template.renderTemplate(tpl, byName["钱小多"].values);
  assert.match(missing.text, /还有1次出门测没交/);
});

test("校验会拦住写死的数字、科目、课名和不可用的空位", () => {
  const { byName, views } = setup();
  const group = workspace.groupStudents(views).find((g) => g.key === byName["李小红"].key);
  const ctx = {
    signature: group.signature,
    members: group.members.map((m) => m.values),
    length: "short",
    forbiddenTerms: aiInput.forbiddenTermsFor(group.members.map((m) => m.facts)),
  };
  const issues = (t) => template.validateTemplate(t, ctx).join("|");
  assert.match(issues("这阶段学了{{lessonRange}}，表现不错。"), /缺少 \{\{name\}\}/);
  assert.match(issues("{{name}}这次数学考了90分"), /数字|科目/);
  assert.match(issues("{{name}}的运动学基础掌握不错"), /写死了课程内容/);
  assert.match(issues("{{name}}要补{{missedLessons}}"), /没有 \{\{missedLessons\}\} 的数据/);
  assert.match(issues("{{name}}{{weak1.advice}}"), /必须放在 \[\[ \]\] 里|没有/);
});

test("编辑时的中文空位名可以和存储格式互转", () => {
  const tpl = "{{name}}在{{weak1.subject}}上还要加把劲。";
  const editable = slots.toEditableText(tpl);
  assert.doesNotMatch(editable, /\{\{/);
  assert.equal(slots.fromEditableText(editable), tpl);
});

test("发给 AI 的内容不含学生真名，名字用占位代替", () => {
  const { views } = setup();
  for (const group of workspace.groupStudents(views)) {
    const payload = JSON.stringify(workspace.buildGeneratePayload(group, { purpose: "阶段学习反馈", advice: "", length: "medium" }));
    for (const s of students) {
      assert.equal(payload.includes(s.name), false, `${group.key} 泄露了 ${s.name}`);
      assert.equal(payload.includes(s.name.slice(1)), false, `${group.key} 泄露了 ${s.name.slice(1)}`);
    }
  }
});

test("多条评语按学生错开分配，换一种说法会换到下一条", () => {
  const { byName } = setup();
  const view = byName["李小红"];
  const templates = ["{{name}}表现稳定A。", "{{name}}表现稳定B。", "{{name}}表现稳定C。"];
  const first = workspace.pickTemplate(templates, view, 0);
  const second = workspace.pickTemplate(templates, view, 1);
  assert.ok(templates.includes(first));
  assert.notEqual(first, second);
  assert.equal(workspace.pickTemplate([], view, 0), null);
});

test("中文句子之间多余的空格会被去掉，预览和复制出去的文字一致", () => {
  const values = { name: "小明", exitMissingCount: null };
  const r = template.renderTemplate("{{name}}这阶段都看完了。 [[还有{{exitMissingCount}}次没交。]] 继续保持 English OK。", values);
  assert.equal(r.text, "小明这阶段都看完了。继续保持English OK。");
  assert.equal(r.parts.map((p) => p.text).join(""), r.text);
});

test("省略片段和空位之间的空格也会去掉", () => {
  const r = template.renderTemplate("还有{{exitMissingCount}}次没交。 {{lessonRange}}一共学了 {{totalLessons}} 讲", {
    exitMissingCount: "7",
    lessonRange: "第1—10讲",
    totalLessons: "10",
  });
  assert.equal(r.text, "还有7次没交。第1—10讲一共学了10讲");
});

test("没看的讲次按科目合并，太多时只列前几讲", () => {
  const f = (subjects) => ({ subjects: subjects.map(([subject, nums]) => ({ subject, missed: nums.map((n) => ({ lessonNumber: n })) })) });
  assert.equal(slots.formatMissed(f([["数学", [1, 2, 3]], ["物理", [5]]])), "数学第1、2、3讲，物理第5讲");
  assert.equal(slots.formatMissed(f([["数学", [1, 2]]])), "第1、2讲");
  assert.equal(slots.formatMissed(f([["数学", [1, 2, 3, 4, 5]], ["物理", [1, 2, 3]]])), "数学第1、2、3、4、5讲，物理第1讲等8讲");
});

const style = require("../.test-build/lib/comment-studio/style.js");

test("微信表情代码原样输出，不会和可省略片段 [[ ]] 混淆", () => {
  const tpl = "{{name}}家长您好，课都看完了[强][[还有{{exitMissingCount}}次出门测没交，这周补上[加油]]]我看一下再跟孩子说[握手]";
  const withMissing = template.renderTemplate(tpl, { name: "小明", exitMissingCount: "2" });
  assert.equal(withMissing.text, "小明家长您好，课都看完了[强]还有2次出门测没交，这周补上[加油]我看一下再跟孩子说[握手]");
  const without = template.renderTemplate(tpl, { name: "小明", exitMissingCount: null });
  assert.equal(without.text, "小明家长您好，课都看完了[强]我看一下再跟孩子说[握手]");
  assert.deepEqual(template.splitOptional(tpl).map((p) => p.optional), [false, true, false]);
});

test("表情位置检查：要紧贴句尾，不能被句号隔开、不能放句首", () => {
  const ok = "{{name}}家长您好，课都看完了，这点很好[强]这周把这讲补上[加油]";
  assert.deepEqual(style.styleIssues(ok, { emoji: true }), []);
  const bad = (t) => style.styleIssues(t, { emoji: true }).join("|");
  assert.match(bad("{{name}}家长您好，课都看完了。[强]这周补上[加油]"), /紧贴/);
  assert.match(bad("{{name}}家长您好，课都看完了[强]。这周补上[加油]"), /紧贴/);
  assert.match(bad("{{name}}家长您好[强]课都看完了"), /紧贴/);
  assert.match(bad("{{name}}家长您好，课都看完了👍"), /手机表情/);
  assert.match(bad("{{name}}家长您好，课都看完了。"), /2～3 处/);
  assert.match(style.styleIssues("课都看完了[强]", { emoji: false }).join("|"), /不用表情/);
});

test("同一个表情可以连写，最多 3 个，且一条里最多一处连写 3 个", () => {
  const issues = (t) => style.styleIssues(t, { emoji: true }).join("|");
  assert.equal(issues("{{name}}家长您好，出门测也交上来了，这一步做得好[强][强][强]这周先补这讲[加油]有不懂的让孩子直接问我[握手]"), "");
  assert.equal(issues("{{name}}家长您好，课都看完了[强][强]这周先补这讲[加油][加油][加油]"), "");
  assert.match(issues("{{name}}家长您好，做得好[强][强][强][强]这周补上[加油]"), /最多连写 3 个/);
  assert.match(issues("{{name}}家长您好，做得好[强][强][强]这周补上[加油][加油][加油]"), /最多一处/);
  assert.match(issues("{{name}}家长您好，做得好[强][加油]这周补上"), /同一个/);
});

test("复制文字时微信表情代码换成通用表情，其他方括号不动", () => {
  assert.equal(
    style.toUnicodeEmoji("课都看完了[强][强]这周先补这讲[加油]有事随时找我[握手]"),
    "课都看完了👍👍这周先补这讲💪有事随时找我🤝",
  );
  assert.equal(style.toUnicodeEmoji("[微笑]和[强 ]不在范围内"), "[微笑]和[强 ]不在范围内");
});

test("请家长只能是提醒督促孩子，不能让家长亲自参与学习过程", () => {
  const chore = (t) => style.styleIssues(t, { emoji: true }).filter((i) => i.includes("亲自参与"));
  const head = "{{name}}家长您好，跟您说一下{{name}}这阶段的学习情况。";
  assert.equal(chore(head + "您有空时听孩子说说记下的是哪一步[握手]").length, 1);
  assert.equal(chore(head + "麻烦您这两天给孩子留一小段不被打扰的时间[握手]这样再回头看就有参考").length, 1);
  assert.equal(chore(head + "让孩子挑一道题讲给您听[加油]").length, 1);
  assert.equal(chore(head + "您有空时陪孩子把错题过一遍[握手]").length, 1);
  assert.equal(chore(head + "麻烦您督促孩子这周把这讲补上[握手]").length, 0);
  assert.equal(chore(head + "您有空时提醒孩子一声，把出门测交上就好[握手]").length, 0);
  assert.equal(chore(head + "课一讲都没落下，所以复习时不用再腾时间补课[强]").length, 0);
});

test("请家长帮忙用“麻烦您”，不用“请您”", () => {
  const qing = (t) => style.styleIssues(t, { emoji: true }).filter((i) => i.includes("不要用“请您"));
  const head = "{{name}}家长您好，跟您说一下{{name}}这阶段的学习情况。";
  assert.equal(qing(head + "请您这周督促孩子把待交的出门测交齐[握手]").length, 1);
  assert.equal(qing(head + "所以想请您这周督促孩子先补上[握手]").length, 1);
  assert.equal(qing(head + "麻烦您这周督促孩子把待交的出门测交齐[握手]").length, 0);
  assert.equal(qing(head + "您有空时提醒孩子一声就好[握手]").length, 0);
});

const presentation = require("../.test-build/lib/learning-feedback/presentation.js");

test("图片表头会去掉省份名称，保留其余标题文字", () => {
  assert.equal(
    presentation.stripProvinceFromTitle("秋季12讲江西高一同步课学情反馈\n这是截止2026-12-10 10:17:02之前的数据"),
    "秋季12讲高一同步课学情反馈\n这是截止2026-12-10 10:17:02之前的数据",
  );
  assert.equal(presentation.stripProvinceFromTitle("2026秋季黑龙江省高一同步课学情反馈"), "2026秋季高一同步课学情反馈");
  assert.equal(presentation.stripProvinceFromTitle("秋季12讲（浙江）高一同步课学情反馈"), "秋季12讲高一同步课学情反馈");
  assert.equal(presentation.stripProvinceFromTitle("高中同步课学情反馈"), "高中同步课学情反馈");
});

test("没交出门测改为输出具体未完成科目，同时兼容旧模板的次数空位", () => {
  const { byName } = setup();
  assert.equal(byName["李小红"].values.exitMissingSubjects, null);
  assert.equal(byName["钱小多"].values.exitMissingSubjects, "数学");
  const tpl = "{{name}}这阶段学了{{lessonRange}}。[[{{exitMissingSubjects}}的出门测还没完成，记得补上。]]";
  assert.equal(template.renderTemplate(tpl, byName["钱小多"].values).text, "小多这阶段学了第1—4讲。数学的出门测还没完成，记得补上。");
  assert.equal(template.renderTemplate(tpl, byName["李小红"].values).text, "小红这阶段学了第1—4讲。");
  const keys = slots.allowedSlots({ watch: "all", perf: "steady" }).map((s) => s.key);
  assert.ok(keys.includes("exitMissingSubjects"));
  assert.ok(!keys.includes("exitMissingCount"));
  assert.ok(slots.slotDef("exitMissingCount"));
});

test("老师手动改一改：允许自由写数字、时间、科目和省略名字，只拦截会填错的格式问题", () => {
  const { byName, views } = setup();
  const group = workspace.groupStudents(views).find((g) => g.key === byName["钱小多"].key);
  const ctx = { signature: group.signature, members: group.members.map((m) => m.values) };
  assert.deepEqual(
    template.validateTeacherEdit("家长您好，这周日晚上8点前把第12讲数学和英语的出门测补齐，每天花20分钟复盘！", ctx),
    [],
  );
  assert.deepEqual(
    template.validateTeacherEdit("{{name}}家长您好，[[还有{{exitMissingCount}}次没交。]]", ctx),
    [],
  );
  assert.match(
    template.validateTeacherEdit("{{name}}家长您好，{不存在的标签}记得补上", ctx).join("|"),
    /不认识的数据标签/,
  );
  assert.match(
    template.validateTeacherEdit("{{name}}家长您好，[[忘了闭合", ctx).join("|"),
    /成对出现/,
  );
  const mixedCtx = {
    signature: group.signature,
    members: [byName["李小红"].values, byName["钱小多"].values],
  };
  assert.match(
    template.validateTeacherEdit("{{name}}家长您好，{{exitMissingSubjects}}的出门测没交", mixedCtx).join("|"),
    /没交出门测科目.*\[\[ 和 \]\]/,
  );
  assert.deepEqual(
    template.validateTeacherEdit("{{name}}家长您好，[[{{exitMissingSubjects}}的出门测没交]]", mixedCtx),
    [],
  );
});

const promptMod = require("../.test-build/lib/comment-studio/prompt.js");

test("老师意见里提到的数字、科目、讲次在 AI 模板校验中放行，未提到的依然拦截", () => {
  const { byName, views } = setup();
  const group = workspace.groupStudents(views).find((g) => g.key === byName["李小红"].key);
  const baseCtx = {
    signature: group.signature,
    members: group.members.map((m) => m.values),
    length: "short",
    forbiddenTerms: [],
  };
  const tpl = "{{name}}家长您好，这周日晚上8点前把数学第12讲的复习做完，加油！";
  assert.match(template.validateTemplate(tpl, baseCtx).join("|"), /数字|科目|讲次/);
  assert.deepEqual(
    template.validateTemplate(tpl, { ...baseCtx, allowedFromTeacher: "结尾提醒这周日晚上8点前把数学第12讲复习完" })
      .filter((i) => !i.includes("太短") && !i.includes("太长")),
    [],
  );
});

test("学生版与走心鼓励风格会写入提示词，且学生版会拦截误写家长称呼", () => {
  const { byName, views } = setup();
  const group = workspace.groupStudents(views).find((g) => g.key === byName["李小红"].key);
  const req = workspace.buildGeneratePayload(group, {
    purpose: "阶段学习反馈",
    advice: "",
    length: "medium",
    audience: "student",
    tone: "warm",
    tweakTarget: "{{name}}同学你好，这阶段跟得不错[强]",
    feedback: "加一句鼓励名句",
  });
  const msgs = promptMod.buildGenerateMessages(req);
  const userMsg = msgs[1].content;
  assert.match(userMsg, /发送对象：学生本人/);
  assert.match(userMsg, /走心鼓励/);
  assert.match(userMsg, /单条微调任务/);
  assert.match(style.styleIssues("{{name}}家长您好，麻烦您督促孩子复习[强][加油]", { emoji: true, audience: "student" }).join("|"), /发给学生本人/);
  assert.deepEqual(style.styleIssues("{{name}}同学你好，这周课都跟下来了[强]这周把错题再过一遍[加油]", { emoji: true, audience: "student" }), []);
});

test("防止同组分数高低写反（如80%写成比83%更高）及0讲穿帮", () => {
  const { byName, views } = setup();
  const group = workspace.groupStudents(views).find((g) => g.key === byName["李小红"].key);
  const ctx = {
    signature: { watch: "all", perf: "steady" },
    members: [
      { ...byName["李小红"].values, exitAvg: "85%", classExitAvg: "80%" },
      { ...byName["李小红"].values, exitAvg: "80%", classExitAvg: "83%" },
    ],
    length: "short",
    forbiddenTerms: [],
  };
  assert.match(
    template.validateTemplate("{{name}}家长您好，平均{{exitAvg}}，比全班同样讲次的{{classExitAvg}}更高。", ctx).join("|"),
    /不是所有学生的出门测都高于全班平均/,
  );
  assert.deepEqual(
    template.validateTemplate("{{name}}家长您好，平均{{exitAvg}}，和全班平均{{classExitAvg}}接近。", ctx)
      .filter((i) => !i.includes("太短") && !i.includes("太长")),
    [],
  );
  const zeroCtx = {
    signature: { watch: "none", perf: null },
    members: [{ ...byName["李小红"].values, watchedLessons: "0", missedCount: "2", missedLessons: "第1、2讲" }],
    length: "short",
    forbiddenTerms: [],
  };
  assert.match(
    template.validateTemplate("{{name}}家长您好，这一阶段{{watchedLessons}}讲都还没看。", zeroCtx).join("|"),
    /0讲|没有 \{\{watchedLessons\}\}|不是没看讲数/,
  );
});

const warmLib = require("../.test-build/lib/comment-studio/warm-library.js");

test("走心鼓励素材库按场景与对象抽取，且自动避开最近用过的名句和真心话", () => {
  const picked = warmLib.pickWarmMaterials(
    { watch: "all", perf: "weak1" },
    "student",
    ["老话说义不精，细思可精", "努力克服，而不是逃避"],
    () => 0,
  );
  assert.equal(picked.sentences.length, 2);
  assert.equal(picked.quotes.length, 2);
  assert.ok(picked.sentences.every((s) => !s.includes("家长") && !s.includes("努力克服，而不是逃避")));
  assert.ok(picked.quotes.every((q) => !q.includes("细思可精")));
});
