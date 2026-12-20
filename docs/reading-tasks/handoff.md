# 阅读任务交接

## 本轮交接

### 2026-12-20 下次从这里开始

**继续功能开发，手工验收由用户后续统一进行。** 新功能的手工验证步骤补到[统一验收清单](manual-acceptance.md)。`feature/sense-examples` 包含原句问答 `a5899b5` 和[简单例句](review.md#按义项生成简单例句) `29a53d9`。模型配置留空，现有开发库未迁移。启用前需在目标库执行 `003_generated_examples.sql` 并由用户指定兼容模型。

### 本地进度和恢复步骤

当前分支 `feature/invite-student-registration` 从验收清单提交 `9c80d4e` 切出。[学生注册与邀请入班](api.md#学生注册与邀请入班)复用后端注册会话。普通登录页和邀请入口都可以注册学生账号。手工验收见清单 A3a–A3c，后续合入顺序排在 `feature/sense-examples` 之后。

1. 先读根目录 `AGENTS.md`、`DESIGN.md`，运行 `git status -sb`、`git log -5 --oneline` 和 `git diff --stat`。本地分支依次叠加，`feature/reading-tasks` 为 `9029774`，退班为 `51c4e29`，删班为 `36a0da9`，原句问答为 `a5899b5`，随后是简单例句。四项尚未推送、创建 PR 或合并。远端写入待用户明确确认，保持 main 不变。
2. 原句问答复验通过。以下命令用于复跑，后端测试会启动隔离的 PostgreSQL 和 Redis 临时容器。

```powershell
pnpm --dir web build
pnpm --dir web test:questions
pnpm --dir web exec oxlint src/pages/reading-tasks/DictionaryText.tsx src/pages/reading-tasks/SentenceQuestion.tsx src/services/api.ts tests/questions.test.mjs
Push-Location server
.\.venv\Scripts\python.exe -m pytest -o addopts= -q --tb=short tests/v1/reading_tasks/test_questions.py
Pop-Location
git diff --check
```

3. 保留本地 `.gitignore` 改动，不提交本机 `.env`、词库或毕业设计材料。

### 原句问答实现与配置

- 用户明确要求**预留模型，在环境变量 example 中写明**。[server/.env.example](../../server/.env.example) 已新建，`OPENAI_MODEL`、`OPENAI_BASE_URL`、`OPENAI_API_KEY` 均留空，未修改真实 `.env`。三项缺一不调用模型。不要擅自选模型或发送真实文章。测试用本地模拟 HTTP 响应，未对接真实模型。
- [阅读页选区](../../web/src/pages/reading-tasks/DictionaryText.tsx)支持选短语或句子后直接打开「原句问答」，单词可从词典浮窗进入。按 Enter 打开，Ctrl/Cmd + Enter 发送，Esc 关闭。只在主动发送时调用，关闭后忽略迟到的回答。从词典返回仍可加入学习。[问答弹窗](../../web/src/pages/reading-tasks/SentenceQuestion.tsx)仅显示纯文本，失败保留问题。
- [后端接口](../../server/src/v1/reading_tasks/questions.py) 为 `POST /v1/classes/{class_id}/readingTasks/{task_id}:askSentence`。仅已发布任务的班级学生可用。服务端核对原文，截取前后各最多 120 字，释放数据库连接后调用模型。每名学生 60 秒内最多 10 次，模型总等待 25 秒，不自动重试。问答不保存、不计查词、不建卡。详见[请求示例与错误处理](api.md#原句问答)。

### 分支与验收约定

- 获准后按 `feature/student-leave-class`、`feature/teacher-delete-class`、`feature/reading-sentence-qa`、`feature/sense-examples` 的顺序合入 `feature/reading-tasks`。开始前检查分支及 PR 状态。
- GitHub 仓库已改名为 `ZadenYip/vibe`，本地 origin 已更新，目录仍叫 `exit-127`。按功能分支提交，PR 目标为 `feature/reading-tasks`，保持 `main` 不变。
- 本轮获准运行 Docker 和 Testcontainers。数据库测试使用隔离容器，不操作真实班级或开发库。未经明确要求，不执行真实词库导入或代启动、重启前后端服务。[PR #7](https://github.com/ZadenYip/vibe/pull/7) 保持草稿，待实际部署验收。

### 最近交付

- [PR #5](https://github.com/ZadenYip/vibe/pull/5) 已合入。卡片不可用时评分返回 `LEARNING_CARD_NOT_FOUND`。内存 SQLite 直接执行取卡 SQL，覆盖优先级、同时间排序、旧版 early、连续学习、跨日和学生隔离。
- [PR #6](https://github.com/ZadenYip/vibe/pull/6) 已合入。新增[完整词典导入器](../../server/scripts/import_dictionary.py)与[操作指南](dictionary-import.md)。分组切换前写完父表尾批次。`--check-only` 只读文件，`--dry-run` 在 PostgreSQL 事务中写入并回滚。实际数据库操作尚未执行。
- [PR #8](https://github.com/ZadenYip/vibe/pull/8) 已合入。使用 RN 多义词样例离线验证词典导入、查询、释义分组和例句顺序。
- [PR #9](https://github.com/ZadenYip/vibe/pull/9) 已合入。选词后点「查词典」或聚焦正文用方向键选词、Enter 查询。浮窗展示原句高亮、词条和建卡操作，右栏展示要求和操作提示。换词或关闭后忽略旧请求结果。真实查词、加入学习与计数仍待联调。
- [PR #10](https://github.com/ZadenYip/vibe/pull/10) 已合入。学习概览与学习过程拆分为 `/study` 和 `/study/review`。刷新学习页直接重新取卡。取卡失败可重试，评分失败禁止重复提交。后续验收部署时也要直接刷新 `/study/review`，检查路由回退和登录会话。
- [PR #11](https://github.com/ZadenYip/vibe/pull/11) 已合入。教师在班级详情点击「邀请学生」，可生成、复制、重置或撤销邀请。学生从「我的班级」输入邀请码，也可打开 `/join-class?invite_code=...`。登录后保留邀请码，学生确认后才加入。后端没有查询现有邀请的接口，生成的链接只在当前页面保留，刷新前请先复制。

- 在[班级详情](../../web/src/pages/classes/ClassPage.tsx)，学生可退出班级，仅所属教师可删除班级。共用[确认弹窗](../../web/src/pages/classes/ClassRemoval.tsx)，成功后返回「我的班级」刷新列表。退班保留统计，重入后沿用。删班后旧邀请失效。两种操作均保留个人学习卡。

## 模型功能验收

| 功能 | 实现说明 | 待验收内容 |
| --- | --- | --- |
| 阅读原句问答 | [接口约定](api.md#原句问答) | 本地复验通过。模型配置按用户要求留空，尚未进行真实模型联调。 |
| 按所选义项生成例句 | [生成与轮换](review.md#按义项生成简单例句) | 本地已实现。真实模型与现有开发库待验收。 |

两项大模型功能的背景见本机 `graduation-work/英语词义学习系统-开题报告写作指南.md`。两项功能共用同一组 `OPENAI_*` 配置。例句仅发送词典材料及上一组例句，自动生成与手动生成均有频率限制。见[例句接口](api.md#生成简单例句)。

## Ant Design 迁移

- 先读 [AGENTS.md](../../AGENTS.md) 和 [DESIGN.md](../../DESIGN.md)。[main.tsx](../../web/src/main.tsx) 的 ConfigProvider 统一简体中文和主题，公共反馈、分页、发布确认放在 [ui.tsx](../../web/src/components/common/ui.tsx)。旧设计变量文件已移除。
- 已安装 antd 6.7.4 和 @ant-design/icons 6.3.4。若在新环境恢复依赖，在 web 目录使用 pnpm install --frozen-lockfile。导航已改到顶部，学生从「学习」入口进入。各业务页面按路由加载。
- 本地模拟数据下检查过创建班级弹窗、桌面及窄屏阅读布局、仅一张当日学习卡的入口。下次重点复核真实登录、创建班级、草稿发布确认、词典切换与评分。不要把模拟页面验证当作真实接口验收。

## 恢复现场

1. 按顶部步骤核对当前分支。后续新功能从已包含前置改动的分支切出，按功能提交。
2. 前端先读 [DESIGN.md](../../DESIGN.md)，先验桌面再验窄屏。文字至少 12px，间距用 4px 或 6px 的倍数。检查键盘、加载、空状态和错误反馈。

## 后续顺序

### 待联调验收

后续按[统一验收清单](manual-acceptance.md)记录结果。以下是联调时需要重点复核的流程。

1. 学生仅剩一张今天稍后到期的学习或重学卡时，概览应显示待学 1 张，只有「开始学习」。点击立即取到该卡。评分后若仍在今日学习阶段，继续出卡，不要求等待或再次点击。若已毕业且下次到期在未来，不应立即出现。评分失败不得自动重试。
2. 用下方样例复核桌面阅读。开始前不展示正文、不计时。开始后检查长文滚动、选词、切换单词、关闭释义和加入学习。核对右栏是否遮挡正文、正文阅读位置是否保持。窄屏检查换行和横向溢出。
3. 教师生成有暗号的邀请，学生用独立会话登录、输入错误暗号后重试，检查新班级出现在列表中。验证重复加入、重置和撤销后旧链接失效。打开分享链接不应直接加入班级。
4. 完整词库只在独立空库先做数据库试运行，保留本机演示库的 bank、river 和卡片引用。`feature/compose-demo` 的 Nginx 代理和路由回退仅做了静态检查，按该分支的 `docs/reading-tasks/demo.md` 验收，另测直接刷新 `/join-class?invite_code=...` 和 `/study/review`。

## 本轮改动位置

| 位置 | 接手时要知道的行为 |
| --- | --- |
| [ReaderPage.tsx](../../web/src/pages/reading-tasks/ReaderPage.tsx)、[ReaderPage.css](../../web/src/pages/reading-tasks/ReaderPage.css)、[DictionaryText.tsx](../../web/src/pages/reading-tasks/DictionaryText.tsx) | 内容区最大 1280px，宽屏正文面板 872px、栏间 24px、右栏 384px。960px 及以下单栏。词典浮窗随选区定位，释义独立滚动。 |
| [StudyPage.tsx](../../web/src/pages/study/StudyPage.tsx)、[ReviewSession.tsx](../../web/src/pages/study/ReviewSession.tsx)、[api.ts](../../web/src/services/api.ts) | 待学数为 `dueCount + newCount + earlyCount`。移除提前复习入口，首次和评分后都请求 `mode: "normal"`。 |
| [router.py](../../server/src/v1/study/router.py)、[test_study_api.py](../../server/tests/v1/study/test_study_api.py) | 普通队列按已到期卡、新卡、当日稍后到期的学习或重学卡依次取卡。第三组限 `queue = 1` 且 `now < due < 北京时间次日零点`。保留旧客户端的 early 模式。调度算法未改。 |
| [复习规则](review.md#选卡边界与概览)、[接口](api.md) | 前后端需同时使用新版。若概览有待学卡但点进去立刻退出，先检查后端是否仍按旧版 normal 过滤。 |

## 演示数据与操作

本地「阅读测试班」的教师为 `teacher01`，学生为 `student01`，初始密码均为 `123456`。使用不同浏览器会话。账号来自 [example.sql](../../docker/pg/init-scripts/example.sql)。本机开发库已导入 [bank 和 river 演示词条](../../docker/pg/demo/reading.sql)，无需重复导入。隔离测试库使用 read，二者数据不同。

先找已有任务 **A Walk by the River**，缺失时再创建。正文为 “I left the bank at five. Then I sat on the bank of the river.”。选中第二个 bank，点「查词典」，选择「河岸」加入学习。翻卡例句应为 “We sat on the bank of the river.”。已添加过的释义不会重复建卡。教师端检查阅读时长、查词次数和新增释义数。

## 验证记录

- 12 月 20 日，邀请注册分支前端构建和相关 Oxlint 通过。浏览器使用模拟接口，先检查 1440px 再检查 320px。窄屏网络失败后重试曾超时，补充错误清除断言后邀请专项 11 个场景和串行回归共 29 个场景均通过。后端 `tests/v1/auth` 和 `tests/v1/classes` 共 79 项通过，隔离容器已回收。真实师生联调留待统一验收。

- 12 月 20 日，简单例句分支在 server 下执行 `.\.venv\Scripts\python.exe -m pytest -o addopts= -q --tb=short tests/v1/study tests/v1/reading_tasks tests/test_import_dictionary.py`，105 项通过。隔离 PostgreSQL 和 Redis 容器已回收。覆盖模型模拟、词形与数量、重复过滤、语义复核失败、跨学生复用、个人重新生成、限流、轮换、未迁移库回退等。前端构建与相关 Oxlint 通过。并行浏览器运行出现退班和问答弹窗超时，web 下改用 `node --test --test-concurrency=1 tests/study.test.mjs tests/questions.test.mjs tests/invitations.test.mjs tests/classes.test.mjs`，原超时设置下 25 个场景通过。

- 12 月 20 日，原句问答[后端专项测试](../../server/tests/v1/reading_tasks/test_questions.py) 9 项通过，包含三项模型配置分别缺失的情况。模型响应由本地 HTTP 传输层模拟，隔离测试容器已回收。上次后端全量为 165 项通过，早于新增的两项配置测试。前端构建和相关 Oxlint 通过，保留原有大包警告。[问答浏览器测试](../../web/tests/questions.test.mjs)先测 1440px 后测 320px，5 个场景全部通过，覆盖选词定位、键盘发送、关闭后忽略迟到回答、失败重试和任务不可访问时返回首页。学习、邀请和班级另 18 个场景通过。浏览器均使用模拟接口。
- 12 月 20 日，后端全量 158 项通过。新增[退班、删班集成测试](../../server/tests/v1/study/test_study_api.py)，使用 Testcontainers 的 PostgreSQL 和 Redis，覆盖权限、旧邀请失效、重新加入、统计保留、原卡复习和阅读窗口心跳。前端构建、相关 Oxlint 和 18 个离线浏览器场景通过，其中[退班与删班](../../web/tests/classes.test.mjs) 5 个。先测 1440px 再测 320px。浏览器使用模拟接口，尚未与真实后端联调。
- 12 月 19 日，[班级邀请离线测试](../../web/tests/invitations.test.mjs) 的 7 个场景通过。1440px 桌面与 320px 窄屏下验证生成和复制、重置与撤销、角色区分、登录返回、暗号重试、失效链接和重复加入。接口与剪贴板均为模拟，尚未进行真实师生联调。
- 12 月 19 日，学习页构建、相关 Oxlint 检查和 [6 个离线浏览器场景](../../web/tests/study.test.mjs) 通过。使用 1440px 和 320px 宽度，覆盖今日学习卡、刷新后重新取卡、例句展开、四档评分、连续取卡、取卡重试、评分响应丢失、空队列和不可用卡片。服务端响应由测试模拟。
- 12 月 19 日，前端生产构建和 DictionaryText 的 Oxlint 检查通过。离线 Chromium 使用模拟接口，按 1440、960、390、320px 的顺序检查浮窗定位和溢出，另验选区与按钮间隔、长文滚动、顶部换向、键盘与焦点、原句高亮、连续换词和迟到响应、加载、空结果、查词失败重试与加入学习失败重试。未连接真实服务。
- 12 月 19 日，以下 68 项离线测试通过，覆盖词典、阅读编辑校验、计时和复习。RN 样例用合成文本按逆序插入，核对释义 1 对应例句 1、2，释义 2 对应例句 3。完整 JSONL 文件离线校验通过，单词 67,984、词性 73,208、释义 99,244、例句 129,186。未启动 Docker、服务或真实数据库。
- 12 月 16 日前端构建通过。静态样例检查了宽屏双栏和窄屏单栏。离线复习测试 21 项通过，另用内存 SQLite 临时验证了选卡顺序和跨日排除。新版尚未做真实页面联调，新增普通取卡集成断言未执行。
- 12 月 15 日旧版在隔离 PostgreSQL、Redis 上通过 132 项测试，含查词建卡、评分回滚、教师发布与草稿并发。该结果早于新版队列和后续变更。

在仓库根目录复跑学习页测试。先构建，测试从 `web/dist` 读取页面并拦截网络请求，无需启动服务。需要已安装项目依赖和匹配的 Playwright Chromium。新环境缺少浏览器时可单独运行 `pnpm --dir web exec playwright-core install chromium --only-shell` 下载。

```powershell
pnpm --dir web build
pnpm --dir web test:study
pnpm --dir web test:invites
pnpm --dir web test:classes
```

在仓库根目录可执行以下后端离线检查：

```powershell
Push-Location server
.venv\Scripts\python.exe -m pytest --noconftest -o addopts= -q `
  tests/test_import_dictionary.py tests/v1/reading_tasks/test_learning.py `
  tests/v1/reading_tasks/test_editor_validation.py tests/v1/reading_tasks/test_timing.py `
  tests/v1/study/test_review.py tests/v1/study/test_overview.py tests/v1/study/test_draw_queue.py
# 仅在本机有 tmp/dictionary.jsonl 时执行
.venv\Scripts\python.exe scripts/import_dictionary.py --check-only
Pop-Location
```

以下命令在 server 目录执行，**会启动临时数据库容器**，仅在用户明确要求后使用：

```powershell
.venv\Scripts\python.exe -m pytest -o addopts= -q
```

## 前端运行与演示部署

本地 Vite 通过 `/v1`、`/healthz` 代理到 8000。Windows 上用户之前在 server 目录使用 `.venv\Scripts\python.exe -m uvicorn main:app --app-dir src --reload --reload-dir src`。省略 reload 时曾遇到 psycopg 与 ProactorEventLoop 不兼容。更多场景见[验收清单](acceptance.md)。
