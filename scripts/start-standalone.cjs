// 启动 next build 生成的 standalone 服务。
// standalone 目录不包含静态资源，这里在启动前把 .next/static 和 public 复制进去，
// 并把 DATA_DIR 默认固定到项目根目录的 data/，避免数据写进每次构建都会被覆盖的 .next 目录。
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const standalone = path.join(root, ".next", "standalone");
const server = path.join(standalone, "server.js");

if (!fs.existsSync(server)) {
  console.error("找不到 .next/standalone/server.js，请先运行 pnpm build。");
  process.exit(1);
}

function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
}

// 读取项目根目录的 .env.local / .env（不覆盖已经设置的环境变量）。
// AI 中转站的地址和 key 放在 .env.local 里，不进代码、不进压缩包。
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || line.trim().startsWith("#")) continue;
    let value = match[2];
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}
loadEnvFile(path.join(root, ".env.local"));
loadEnvFile(path.join(root, ".env"));

copyDir(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"));
copyDir(path.join(root, "public"), path.join(standalone, "public"));

process.env.DATA_DIR = process.env.DATA_DIR || path.join(root, "data");
process.env.PORT = process.env.PORT || "3000";
process.env.HOSTNAME = process.env.HOSTNAME || "0.0.0.0";

process.chdir(standalone);
require(server);
