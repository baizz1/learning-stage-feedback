# AGENTS.md — AI 辅助开发指南

本文档面向参与二次开发的开发者与 AI 编程助手（Codex、Claude Code、Cursor 等），帮助快速理解仓库结构、数据流、关键约束与发布流程。

## 1. 项目概览

**学情评语工作台（follow-class-reminder / learning-stage-feedback）**：老师拖入高中同步课学情 Excel 后，前端解析并按学生表现自动分组，后端调用 OpenAI 兼容大模型为每一类学生生成可复用的评语模板，老师挑选、AI 微调或手动修改后逐个复制（支持“表格图片 + 文字”同时粘贴到微信 / 企业微信）。

- `/`：重定向到 `/learning-stage-feedback`
- `/login`：登录页（无自助注册，由管理员创建老师账号）
- `/learning-stage-feedback`：主工作台

## 2. 技术栈与运行环境

- **框架**：Next.js 15（App Router，`output: "standalone"`）
- **UI**：React 19、TypeScript 5.9、CSS Modules、`lucide-react`
- **Excel 解析**：`xlsx`（浏览器端解析）
- **图片生成**：原生 HTML5 Canvas（浏览器端渲染 PNG）
- **数据库**：Node.js 内置 `node:sqlite`（`DatabaseSync`，WAL 模式，单进程部署）
- **运行时要求**：**Node.js >= 22.13（生产环境使用 Node 24）**、`pnpm`
- **打包注意事项**：`src/lib/server/db.ts` 通过 `process.getBuiltinModule("node:sqlite")` 动态获取，避免 webpack 打包报错；`next.config.ts` 已开启 `ignoreBuildErrors` / `ignoreDuringBuilds`，因此修改代码后**必须手动运行 `pnpm typecheck` 与 `pnpm test`**。

## 3. 目录与模块职责

```text
src/
├── middleware.ts                         # 第一道门：cookie 检查、反向代理 Host 头重定向、clip-images GET 放行
├── app/
│   ├── page.tsx                          # 重定向至 /learning-stage-feedback
│   ├── login/page.tsx                    # 登录页面
│   ├── learning-stage-feedback/page.tsx  # 主工作台页面
│   └── api/
│       ├── auth/{login,logout,me,password}/route.ts
│       ├── admin/users/route.ts & [id]/route.ts
│       ├── clip-images/route.ts & [file]/route.ts   # 复制图文时的临时 PNG 存储/读取（GET 免登录供聊天软件抓图）
│       └── comment-studio/
│           ├── status/route.ts           # 检查 LLM 是否配置
│           ├── generate/route.ts         # AI 生成 / 按意见重写 / 单条微调 + 校验与自动返工
│           ├── comments/route.ts & [id]/route.ts    # 个人评语库 CRUD
│           ├── batches/route.ts & [id]/route.ts     # 反馈批次记录
│           ├── sends/route.ts            # 复制发送存档（upsert）
│           ├── history/route.ts          # 近期已发记录（供避重）
│           └── archive-search/route.ts   # 存档检索
├── components/comment-studio/
│   ├── CommentStudio.tsx                 # 主状态机：导表、并发生成队列(MAX_PARALLEL=3)、重写与单条 AI 微调
│   ├── SettingsPanel.tsx                 # 顶部常驻快捷栏（发给家长/学生、务实交代/走心鼓励）+ 折叠详细设置
│   ├── GroupBoard.tsx                    # 分组列表、候选卡片、AI 微调输入框、手动编辑器（光标插入+实时预览）
│   ├── StudentList.tsx                   # 逐个发给家长视图：复制图文 / 仅图片 / 仅文字 / 复制姓名
│   ├── TemplateView.tsx                  # 模板渲染高亮（空位标签 + 微信表情贴纸预览）
│   ├── LibraryDrawer.tsx                 # 个人评语库抽屉
│   ├── ArchiveDrawer.tsx                 # 历史发送存档抽屉
│   ├── AccountDrawer.tsx                 # 账号管理与修改密码
│   ├── persist.ts                        # 浏览器 IndexedDB 工作进度持久化（按账号隔离）
│   ├── types.ts                          # Settings、Candidate、GroupState 等前端类型
│   └── CommentStudio.module.css          # 海洋浅蓝主题样式
├── lib/
│   ├── learning-feedback/
│   │   ├── parser.ts                     # 解析 Excel、合并补课行、提取 sourceTitle
│   │   ├── analysis.ts                   # 传统分析逻辑与姓名简称工具 friendlyName
│   │   ├── presentation.ts               # 家长版表格列定义、展示值预处理、stripProvinceFromTitle
│   │   ├── image.ts                      # Canvas 绘制高清大字体表格 PNG
│   │   ├── clipboard.ts                  # 剪贴板写入（图文 HTML / PNG / 纯文本）
│   │   └── types.ts                      # 表格行与分析类型
│   ├── comment-studio/
│   │   ├── facts.ts                      # 学生事实聚合、建议薄弱科目、分组 Signature 计算
│   │   ├── slots.ts                      # 空位定义、{{exitMissingSubjects}} 与旧空位兼容、中英文空位互转
│   │   ├── template.ts                   # [[ ]] 可选片段渲染、AI 严格校验 validateTemplate、老师宽松校验 validateTeacherEdit
│   │   ├── warm-library.ts               # 「走心鼓励」语料库（15 真心话 + 15 名句）与防撞句抽取 pickWarmMaterials
│   │   ├── prompt.ts                     # 系统/用户提示词、学生版与走心版规则、单条微调指令
│   │   ├── style.ts                      # AI 腔检查、微信表情位置校验、toUnicodeEmoji、学生版禁词
│   │   ├── similarity.ts                 # 与近期已发评语相似度与重复短语检查
│   │   ├── plans.ts                      # 写法骨架轮换（开头/收尾/请家长/方法）
│   │   ├── teacher-rules.ts              # 识别老师意见中的硬性原话要求并兜底补齐
│   │   ├── ai-input.ts                   # 脱敏学生事实摘要 describeFactsForAi、forbiddenTermsFor
│   │   ├── knowledge.ts                  # 知识点素材匹配
│   │   ├── workspace.ts                  # 分组、代表学生选择、buildGeneratePayload、轮换分配 pickTemplate
│   │   ├── llm.ts                        # OpenAI 兼容 /chat/completions 客户端
│   │   ├── client.ts                     # 前端 API 封装
│   │   └── records.ts                    # StoredComment 等共享记录类型
│   └── server/
│       ├── db.ts                         # SQLite 初始化、WAL、schema、事务封装
│       ├── auth.ts                       # scrypt 加盐哈希、登录锁定、首次建管理员与旧 JSON 迁移
│       ├── session.ts                    # 会话 token 哈希、withUser 鉴权包装
│       ├── comments.ts                   # 评语库 DB 操作
│       ├── archive.ts                    # batches / sends 存档与近期模板查询
│       └── clip-images.ts                # 临时剪贴板 PNG 读写与清理
└── data/knowledge-library/               # 8 学科共 141 条知识点易错点与建议（JSON）

scripts/
├── start-standalone.cjs                  # 生产启动器：读 .env.local/.env，拷贝 .next/static 与 public 到 standalone
├── run-forever.sh                        # 简易进程守护脚本（无 systemd 时使用）
├── run-tests.cjs                         # 编译 TS 到 .test-build 并运行 node --test
├── check-knowledge-library.cjs           # 校验知识库与课次名匹配
├── generate-parent-materials.cjs         # 使用 LLM 将知识库改写为家长可读建议
└── patch-next-windows-standalone.cjs     # Windows 下 Next standalone 兼容补丁

test/
├── comment-studio.test.cjs               # 分组、空位、校验、表情、走心语料库等测试
├── learning-feedback.analysis.test.cjs   # Excel 解析与学情分析测试
└── server.test.cjs                       # 鉴权、存档、相似度、写法、老师规则测试

docs/
└── completion-feedback-mapping.md        # 完课反馈知识点映射说明
```

## 4. 核心数据流

1. **导入与分组**：浏览器端 `parser.ts` 解析 Excel → `facts.ts` 计算每位学生的出勤、出门测与 `Signature`（`watch|perf`）→ `workspace.ts` 归组（老师可在页面手动改薄弱科目触发重新分组）。
2. **AI 起草评语**：`CommentStudio.tsx` 调用 `buildGeneratePayload`（脱敏不含真名）→ `POST /api/comment-studio/generate` → 服务器从 `sends` 查近期评语做避重 + `plans.ts` 挑写法 + `warm-library.ts` 抽走心素材 → `llm.ts` 请求 `/chat/completions` → `validateTemplate`（硬校验）与 `styleIssues`（软校验）→ 未通过时带着具体问题自动返工 1 次 → 对老师点名要加的原话用 `applyRules` 兜底补齐。
3. **老师挑选与修改**：
   - **底部按意见重写**：保留并合并意见到 `group.feedback`，重生成后自动选中新版第 1 条为“使用中”。
   - **单条 AI 微调**：传入 `tweakTarget` + `feedback`，`count: 1`，保留原句骨架只改指定点。
   - **单条手动改**：走 `validateTeacherEdit`（宽松校验），支持光标插入数据标签、可选空位自动包 `[[ ]]`、下方实时预览。
4. **渲染与复制发送**：`StudentList.tsx` 调用 `image.ts`（`stripProvinceFromTitle` + 放大加粗 Canvas PNG）与 `clipboard.ts`；在 HTTPS 下同时写入图片链接 HTML（`/api/clip-images/<uuid>.png`）和文本（微信表情代码转为通用 emoji，见 `toUnicodeEmoji`），并调用 `POST /api/comment-studio/sends` 写入存档供下次避重。

## 5. SQLite 数据库结构（`$DATA_DIR/app.db`）

- `users`：`id`, `username` (UNIQUE), `display_name`, `password_hash`, `role` (`admin`/`teacher`), `disabled`, `created_at`, `last_login_at`
- `sessions`：`token_hash`, `user_id`, `created_at`, `expires_at`
- `comments`：`id`, `user_id`, `title`, `text`, `signature_key`, `signature_label`, `purpose`, `created_at`, `updated_at`, `use_count`, `last_used_at`
- `batches`：`id`, `user_id`, `file_name`, `purpose`, `student_count`, `created_at`
- `sends`：`id`, `user_id`, `batch_id`, `student_key`, `student_id`, `student_name`, `signature_key`, `template`, `template_anon`, `text`, `facts_json`, `created_at`, `updated_at`（`UNIQUE (batch_id, student_key)`）

## 6. 关键约束与常见坑

1. **LLM 接口约束**：`src/lib/comment-studio/llm.ts` 只允许调用 OpenAI 兼容的 `/chat/completions`，**不要**改用 `/responses`。
2. **反向代理 Redirect**：`src/middleware.ts` 在 Caddy 后面运行时 `request.nextUrl` 会得到 `127.0.0.1:3001`，因此重定向登录页必须基于请求头里的 `Host` 拼接地址。
3. **两套校验不要混淆**：
   - `validateTemplate`：校验 **AI 输出**。禁止未授权的数字/科目/讲次（但放行老师意见中明确提到的 `allowedFromTeacher`）；逐一检查全组学生的 `exitAvg` vs `classExitAvg` 避免分数高低写反；禁止 `0讲/0节/0次`。
   - `validateTeacherEdit`：校验 **老师手动改一改**。允许老师自由手写数字、时间、科目、讲次或省略 `{名字}`，只拦真正会导致填错的语法问题。
4. **旧空位兼容**：`slots.ts` 的 `SLOT_DEFS` 已将 `exitMissingCount` 替换为 `exitMissingSubjects`，但 `LEGACY_SLOT_DEFS` 保留了 `exitMissingCount` 以便历史评语库继续正常渲染与编辑，**不要**删除 `LEGACY_SLOT_DEFS`。
5. **学生版硬约束**：`audience === "student"` 时系统提示词和校验都会拦截“家长 / 麻烦您 / 督促孩子”。
6. **生产启动方式**：`pnpm start` 实际运行 `scripts/start-standalone.cjs`，它会在启动前把 `.next/static` 和 `public` 拷贝进 `.next/standalone` 并加载 `.env.local`。直接跑 `node .next/standalone/server.js` 会缺静态资源和环境变量。
7. **剪贴板与 HTTPS**：浏览器只在 HTTPS 页面允许写入图片到剪贴板，生产环境应由 Caddy/Nginx 终止 TLS 反代到本机端口。`/api/clip-images/[file]` 的 GET 必须保持免登录（企业微信/微信拉取图片时不带 cookie）。
8. **安全红线**：**绝不提交** `.env.local`、`data/`、`*.db`、API key、服务器真实 IP/密码、老师手机号或学生真实学情数据。

## 7. 常用命令与部署

```bash
pnpm install              # 安装依赖
pnpm dev                  # 本地开发 (http://127.0.0.1:3000)
pnpm typecheck            # TypeScript 类型检查（next build 跳过了类型检查，必跑）
pnpm test                 # 运行全部单元测试（当前 77 项，使用 node --test）
pnpm check:knowledge      # 校验 8 学科知识点库
pnpm build                # 生产构建（standalone）
PORT=3001 HOSTNAME=127.0.0.1 DATA_DIR=/var/lib/learning-feedback pnpm start
```

生产环境推荐使用 `systemd` 管理服务（`learning-feedback.service` + `caddy-feedback.service`）。每次更新代码后执行：

```bash
pnpm typecheck && pnpm test && pnpm build
systemctl restart learning-feedback.service
```

> 提示：浏览器前端静态资源更新后，提醒使用中的老师刷新页面。
