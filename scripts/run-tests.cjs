// 把 src/lib 下的纯逻辑编译成 CommonJS，再用 node:test 跑 test/ 里的测试。
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
const out = path.join(root, ".test-build");
fs.rmSync(out, { recursive: true, force: true });

const files = [
  "src/lib/learning-feedback/types.ts",
  "src/lib/learning-feedback/analysis.ts",
  "src/lib/learning-feedback/parser.ts",
  "src/lib/learning-feedback/presentation.ts",
  ...fs
    .readdirSync(path.join(root, "src/lib/comment-studio"))
    .filter((f) => f.endsWith(".ts") && !["llm.ts", "client.ts"].includes(f))
    .map((f) => `src/lib/comment-studio/${f}`),
  // 服务器端的数据库、账号、评语库、存档（session.ts 依赖 Next，不在这里测）
  "src/lib/server/db.ts",
  "src/lib/server/auth.ts",
  "src/lib/server/comments.ts",
  "src/lib/server/archive.ts",
];

execFileSync(
  process.execPath,
  [
    tsc,
    ...files,
    "--target", "es2022",
    "--module", "commonjs",
    "--moduleResolution", "node",
    "--resolveJsonModule",
    "--skipLibCheck",
    "--esModuleInterop",
    "--types", "node",
    "--rootDir", "src",
    "--outDir", out,
  ],
  { cwd: root, stdio: "inherit" },
);

const tests = fs.readdirSync(path.join(root, "test")).filter((f) => f.endsWith(".test.cjs")).map((f) => path.join("test", f));
execFileSync(process.execPath, ["--test", ...tests], { cwd: root, stdio: "inherit" });
