# CLAUDE.md

请优先完整阅读 [`AGENTS.md`](./AGENTS.md)，其中包含本项目的架构、模块职责、数据流、SQLite 表结构、关键约束与部署方式。

## 速查规则

- **技术栈**：Next.js 15 App Router (`output: "standalone"`)、React 19、TypeScript 5.9、Node 24 内置 `node:sqlite`（`process.getBuiltinModule("node:sqlite")`）、CSS Modules、`xlsx`。
- **必跑验证**（`next build` 已忽略类型检查）：
  ```bash
  pnpm typecheck
  pnpm test
  pnpm check:knowledge
  ```
- **不要混淆两套校验**：
  - AI 生成走 `validateTemplate`（严格，支持 `allowedFromTeacher` 放行老师提到的数字/科目/讲次，全组检查 `exitAvg` vs `classExitAvg` 方向，拦截 `0讲`）。
  - 老师手动“改一改”走 `validateTeacherEdit`（宽松，允许自由手写数字、时间、科目、讲次、省略 `{名字}`）。
- **兼容与安全**：
  - 保留 `src/lib/comment-studio/slots.ts` 中的 `LEGACY_SLOT_DEFS`（`exitMissingCount`）以兼容历史评语库。
  - `llm.ts` 只调用 `/chat/completions`，不要改为 `/responses`。
  - `src/middleware.ts` 在反代后必须依据 `Host` 头拼接重定向，且保持 `GET /api/clip-images/<uuid>.png` 免登录。
  - 生产环境通过 `node scripts/start-standalone.cjs` 启动（不要直接跑 `.next/standalone/server.js`）。
  - 绝不提交 `.env.local`、`data/`、`*.db`、密钥、服务器真实 IP 或学生/老师隐私数据。
