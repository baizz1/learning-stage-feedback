# 教学工具台 · 学情评语

拖入学情 Excel，程序按学生情况自动分组，AI 为每一类学生起草评语，老师挑选后逐个复制给家长。满意的评语存进评语库，下次直接复用。每位老师用自己的账号登录，发过的评语自动存档，下次写评语时会和每个学生最近几次收到的错开，家长不会觉得是套话。

- `/`：自动跳转到 `/learning-stage-feedback`
- `/login`：登录
- `/learning-stage-feedback`：学情评语

## 怎么用（老师视角）

0. **登录**：用管理员开的账号登录（没有自助注册）。每位老师的评语库、存档、浏览器里的进度都互相隔离。右上角点自己的名字可以改密码、退出；管理员还能在这里开账号、重置密码、停用账号。
1. **拖入学情 Excel**：程序自动把学生分成十来类情况（例如“全部看完 · 1 科薄弱”“有缺课 · 出门测多数没交”“基本没看”）。
2. **写下这次的要求**：导入后先选反馈目的（阶段反馈、期中前提醒、缺课补课提醒……）、给 AI 的建议、评语长度、要不要加表情（评语里写成 `[强]` `[加油]` `[握手]`，复制时自动换成通用表情 👍 💪 🤝，微信、企业微信都能正常显示）、**和以前发的评语错开**（不用管 / 上一次 / 最近 3 次 / 最近 5 次，默认最近 3 次），点“开始写评语”才会调用 AI。要求会记住，下次直接点开始即可。
3. **① 按情况挑评语**：每一类 AI 写 3 条，默认已经选好第 1 条，老师什么都不做也能直接用。
   - 不满意：在“告诉 AI 哪里要改”里写意见（或点“再短一点”等快捷按钮），重新写 3 条。
   - 想多样一点：多选几条，同一类学生会轮流使用。
   - 自己改：点“改一改”，花括号里的 `{名字}` 等会自动换成每个学生的数据。
   - 满意的：点“存入评语库”。
4. **② 逐个发给家长**：每个学生的评语已经代入了自己的讲次、正确率、薄弱讲次和学习建议。可以直接改文字、点“换一种说法”、一键复制“图片 + 评语”或只复制文字。需要时点“调整重点科目”改某个学生重点说哪科。
5. **下次再拖入新表**：评语库里已有的情况直接用存好的评语，不再调用 AI，只有新情况才让 AI 写。开了“错开”时，和这一类学生最近收到过的太像的评语库评语不会自动用，改由 AI 重新写。
6. **存档**：每复制一次（图片+评语或只复制文字），这个学生这次的评语就存进服务器上的存档（同一次反馈里复制多次只留最后一次；点“已复制”标记取消会从存档里删掉）。右上角“存档”按次查看，也可以搜学生名字看他历次收到的评语；学生卡片上的“以前的（N）”直接跳过去。

## 设计要点

- **代码负责事实，AI 负责写法**：出勤、出门测、和全班平均的差距、薄弱科目、最差的一讲、对应知识点的常见错误和建议，都由代码从表格和 `src/data/knowledge-library` 计算出来。AI 只写带空位（`{{name}}`、`{{weak1.lesson}}`……）的评语模板，代码再给每个学生填进去。
- **一类学生一次调用**：220 人左右的表通常分成 11 类，一共约 11 次 AI 调用，每次 15–30 秒，最多 3 类并行。
- **自动检查**：AI 写的模板必须用对空位，不能写死数字、科目、课名；会代入这一类的每个学生试填并检查长度。不合格的会让 AI 自己修一次，仍不合格就不显示。
- **隐私**：Excel 在浏览器里解析。发给 AI 的只有一个代表学生的去名字数据（名字换成“某某”，不含学号），真实名字只在浏览器里填进评语。存档（含学生名字和发出去的评语）保存在本服务器的数据库里，只有这位老师自己能看到。
- **和以前错开（差异化）**：
  - 存档里每条记录另存一份“去掉名字的模板”（没改过就是原模板；老师改过的，把全名、名字都换成 `{{name}}`）。
  - 写评语时，服务器按这一组学生去存档里查每人最近 N 次（不含这一次）用过的模板，去重后取用得最多的 6 条写进提示词，要求 AI 换开头、换结构、换结尾、换表情位置。
  - AI 写完后程序再比一次：去掉空位、表情、数字和标点后按相邻两字的重合度比较（≥0.45 算太像），并单独看“您好”后的第一句和最后一句是否相同。太像的让 AI 返工一次（不会因此丢掉评语）。
  - 给每个学生分配评语时，也会优先挑和他本人最近收到的不像的那条。
  - “最近 N 次”是滑动的：只和最近几次比，不和很久以前的比，否则越往后越难写出不一样的。

## 学情 Excel 规则

目标工作表兼容“学情阶段反馈”和“学情阶段反馈表”，程序会在前 20 行中寻找实际表头。识别字段：

- 基础情况：学生ID、学生姓名、课次讲数、课次名称、科目、专属辅师
- 出勤情况：出勤时长、回放观看时长、完课时长（分钟）
- 课堂参与：答题数、答题正确数、总题数、正确率（用于反馈图片展示）
- 课后练习：出门测得分、出门测总分、出门测正确率

每个学生卡片上的复制方式：

每个学生卡片上有三个复制按钮，微信和企业微信都能用：

- **复制图片+文字**（主按钮）：表格图片先传到服务器（`DATA_DIR/clip-images/`，随机文件名，24 小时后自动删除），剪贴板里放一段写着图片地址的 HTML 和纯文字评语。粘贴时聊天软件按地址去取图，一次粘出图片和文字。企业微信、微信都已实测可用。
  - 企业微信不认 HTML 里内嵌的 base64 图片（只粘出文字），所以要用图片地址。图片地址 `/api/clip-images/<随机名>.png` 不需要登录（聊天软件取图时没有登录 cookie），上传需要登录。
  - http 页面上退回旧写法（base64 内嵌），只有微信能出图。
- **复制图片**：往剪贴板放一张真正的 PNG 图片，微信、企业微信都能粘。要求页面是 https（浏览器的限制）。只复制图片不会标成“已复制”、不存档。
- **复制文字**：只复制评语。

表情：网页只能往剪贴板写纯文字、HTML、图片这几种通用格式。微信、企业微信自己复制带表情的内容时，表情记录在它们专用的剪贴板格式里（`WeWork Message`、`WeChat_RichEdit_Format`），网页写不了，所以 `[强]` 这类微信表情代码从网页复制出去，在企业微信里始终是文字（发出去也不变）。因此“复制图片+文字”和“复制文字”都会把它们换成通用表情：`[强]`→👍、`[加油]`→💪、`[握手]`→🤝（代码在 `src/lib/comment-studio/style.ts` 的 `toUnicodeEmoji`）。评语内部仍存代码，AI 写评语的规则和查重都按代码来。

## HTTPS

网页服务只监听本机 `127.0.0.1:3001`，外面统一经过 Caddy 的 HTTPS（浏览器只在 https 页面上允许网页往剪贴板写图片）：

- `https://<your-server-ip>:3000`：老地址。打开 `http://<your-server-ip>:3000` 会自动跳到同一端口的 https（Caddy 的 `http_redirect`）。
- `https://<your-server-ip>:3443`：之前用的地址，照样能用，http 同样自动跳 https。

证书是 Let's Encrypt 的 IP 证书（6 天有效，Caddy 自动续期，用 80 端口做验证，所以 80 端口要一直空着并能从外网访问）。

- Caddy 配置示例：`/opt/caddy/Caddyfile`；状态：`systemctl status caddy-feedback`；日志：`journalctl -u caddy-feedback`
- 网页服务建议用 `systemd` 托管（例如 `learning-feedback.service`）：工作目录指向项目根目录，环境变量设置 `PORT=3001`、`HOSTNAME=127.0.0.1`、`DATA_DIR=/var/lib/learning-feedback`，启动命令 `node scripts/start-standalone.cjs`，`Restart=always`。更新构建后执行 `systemctl restart learning-feedback.service`。
- 没有 systemd 时也可用 `PORT=3001 HOSTNAME=127.0.0.1 DATA_DIR=/var/lib/learning-feedback setsid nohup scripts/run-forever.sh >> /var/lib/learning-feedback/server.log 2>&1 &`。
- 网页服务在 Caddy 后面，`request.nextUrl` 拿到的是 `localhost:3001`，所以 `src/middleware.ts` 跳登录页时按浏览器发来的 Host 头拼地址。
- `.env.local` 里的 `HTTPS_REDIRECT_ORIGIN` 是给“直接用 http 访问网页服务”时兜底跳 https 的，现在外面访问不到 3001，基本用不到。

**进度自动保存**：导入的表格、AI 写的评语、选中的评语、手改的内容和“已复制”标记都保存在老师自己浏览器的 IndexedDB 里（按账号分开）。刷新或关掉浏览器后再打开会接着上次的进度；点“换一张表”会被新表覆盖。换电脑或换浏览器看不到做到一半的进度；评语库和存档在服务器上，换电脑登录同一个账号都能看到。

## AI 配置

使用 OpenAI 兼容接口，**只调用 `/chat/completions`**（不要用 `/responses`，部分中转站会注入额外的系统提示）。在项目根目录创建 `.env.local`（已被 `.gitignore` 忽略，不要提交、不要打包）：

```bash
LLM_BASE_URL=https://你的中转站/v1
LLM_API_KEY=sk-...
# 可选
LLM_MODEL=gpt-6.2-sol
LLM_FALLBACK_MODEL=
LLM_TIMEOUT_MS=120000
```

`pnpm start`（`scripts/start-standalone.cjs`）启动时会读取 `.env.local` 和 `.env`，已有的环境变量优先。没配置 AI 时页面会提示“AI 未配置”，评语库里的评语仍然可以用；还没有评语的情况先用系统自带的写法。

`scripts/generate-parent-materials.cjs` 用同一个配置把知识库条目改写成家长能看懂的“常见错误 / 学习建议”（已生成好，新增知识库条目后再运行）。

## 本地开发

需要 Node.js 20 及以上、pnpm。

```bash
pnpm install
pnpm dev
```

打开 `http://127.0.0.1:3000`。

## 测试

```bash
pnpm test             # 解析、分析、分组、模板代入与校验
pnpm typecheck
pnpm check:knowledge  # 知识库与课次名匹配
```

## 服务器部署

```bash
pnpm install
pnpm build
PORT=3000 DATA_DIR=/var/lib/learning-feedback pnpm start
```

- `PORT`：监听端口，默认 `3000`。
- `DATA_DIR`：数据目录，默认项目根目录下的 `data/`。建议放在项目目录之外，方便升级和备份。
- 数据在 `DATA_DIR/app.db`（Node 24 自带的 SQLite，不用另装数据库）：账号、登录状态、评语库（每位老师各一份）、存档。备份时**先停服务**再复制 `app.db`（以及同目录的 `app.db-wal`、`app.db-shm`，如果有的话）；或者不停服务用 `sqlite3 app.db ".backup 备份.db"`。
- 从旧版本升级：第一次启动建管理员时，旧的 `app-data.json` 里的评语库会归到管理员名下，原文件改名为 `app-data.json.migrated-时间戳` 保留。
- 需要 Node.js 24 或更新版本（用到内置的 `node:sqlite`）。

用 pm2 常驻（**必须单进程**，不要用 cluster 模式）：

```bash
PORT=3000 DATA_DIR=/var/lib/learning-feedback pm2 start scripts/start-standalone.cjs --name learning-feedback
pm2 save
```

没有 pm2/systemd 的机器可以用自带的简易守护脚本（服务退出后自动重启，但机器重启后需要手动再执行一次）：

```bash
DATA_DIR=/var/lib/learning-feedback PORT=3000 setsid nohup scripts/run-forever.sh >> /var/lib/learning-feedback/server.log 2>&1 &
```

**账号**：第一次启动（数据库里还没有任何账号）时，用 `.env.local` 里的 `ADMIN_USER` / `ADMIN_PASSWORD` 建管理员；没设置的话沿用旧版的 `ACCESS_USER` / `ACCESS_PASSWORD`。之后管理员在页面上给老师开账号，环境变量就不再起作用（改管理员密码请在页面上改）。

- 页面和接口都要登录；没登录的页面跳到 `/login`，接口返回 401。
- 密码用 scrypt 加盐保存；登录 30 天有效（cookie 是 httpOnly，HTTPS 下自动加 secure）。
- 同一账号连续输错 5 次锁 5 分钟（经过反向代理拿得到真实 IP 时，同一 IP 也会锁）。
- 停用账号或重置密码后，这个账号已经登录的地方会立即失效。

前面建议用 Nginx 反向代理并配置 HTTPS（HTTPS 下才能直接复制图片）。AI 生成一次可能要 30–90 秒，**需要调大超时**：

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 300s;
}
```

AI 接口会消耗额度；所有页面和接口都必须登录才能用。现在是 HTTP 访问，密码在网络上是明文传输的，正式对外开放建议配上 HTTPS。

## Windows 注意

`pnpm build` 在 Windows 上会先运行 `scripts/patch-next-windows-standalone.cjs` 修复 Next standalone 的 symlink 问题；Linux 服务器上该脚本会自动跳过。

## 近期功能特性

- **表格图片优化**（`src/lib/learning-feedback/presentation.ts`、`image.ts`）：自动去除表头标题里的省级行政区名称（避免多省份导出时后台只显示首省造成误导）；整体放大并加粗标题与正文（主标题 `30px`、数据正文 `20px`），并按括号整齐换行。
- **出门测未完成具体科目**：AI 生成新评语时使用 `{{exitMissingSubjects}}`（如“数学”“数学和物理”），不再笼统提示“还有几次没交”；同时保留对历史评语库旧模板 `{{exitMissingCount}}` 的向后兼容。
- **顶部常驻快捷切换**（`SettingsPanel.tsx`）：工作区顶部直接提供 **发给谁（发给家长 / 发给学生）** 与 **语气风格（务实交代 / 走心鼓励）** 切换；选择后点击「按新设置重写」即可生效。
- **走心鼓励动态语料库**（`src/lib/comment-studio/warm-library.ts`）：内置 15 条朴实真诚的老师口吻句子（5 种角度）与 15 条简短经典名句，按学生分组情况与发送对象自动筛选并避开近期已用素材，每次抽取 2 句真心话 + 2 句名句注入提示词。
- **单条 AI 微调与宽松手动编辑**（`GroupBoard.tsx`、`template.ts`）：每条评语卡片同时支持「AI 微调」（保留原句结构只改指定点）和「手动改」（`validateTeacherEdit` 放行老师手写数字/时间/科目/讲次，支持光标处插入数据标签与可选空位自动包 `[[ ]]`，下方带实时预览）。
- **严谨度护栏**：AI 校验允许老师在整体要求/修改意见里明确提到的数字、科目、讲次（`allowedFromTeacher`）；跨全组核对 `exitAvg` 与 `classExitAvg` 方向，防止写死“比全班更高”在同组学生上穿帮；禁止在“基本没看”组暴露 `watchedLessons` 并拦截 `0讲/0节/0次`。

## 协作与 AI 辅助开发

如果使用 Codex、Claude Code、Cursor 等 AI 编程工具进行二次开发，请先阅读仓库根目录的 [`AGENTS.md`](./AGENTS.md)（Claude Code 也会自动读取 [`CLAUDE.md`](./CLAUDE.md)），其中包含完整目录职责、数据流、数据库表结构、关键约束与验证命令。
