# 阅读任务交接

[模块总览](../reading-tasks.md) · [统一手工验收清单](manual-acceptance.md) · [接口约定](api.md)

## 本轮交接

**2026-12-20 · 下次优先开发学生个人学习统计。** 目前学习概览只有卡片总数和待学队列，单张卡已有复习记录，个人汇总尚未实现。本轮只更新交接。用户希望先开发业务功能，暂缓演示部署，手工验收留到最后统一进行。

下次可直接发送这句话：

> 请读 docs/reading-tasks/handoff.md，继续在 feature/reading-tasks 开发学生个人学习统计，完成前后端、自动化测试和文档。暂不做演示部署。

### 下一步：学生个人学习统计

先按[恢复现场](#恢复现场)检查本地提交，再从[学习概览](../../web/src/pages/study/StudyPage.tsx)和[学习接口](../../server/src/v1/study/router.py)入手。以下是建议方案，指标和接口尚未定稿，开题报告未逐项指定。

| 展示内容 | 建议统计口径 |
| --- | --- |
| 今日学习 | 今日首次建卡的义项数、成功评分次数、评分耗时之和 |
| 近七天趋势 | 含今天及之前六个北京时间自然日，按日期升序展示每天的新增义项数与评分次数，缺失日期补零 |
| 评分分布 | 默认按全部历史评分计算「忘记了、困难、记住了、很轻松」各自的次数及占比。无评分时避免除零 |
| 累计学习 | 首次建卡或成功评分的日期去重计天数，另列累计评分次数和评分耗时 |

**实现要点**

1. 复用 `StudentUser` 的会话身份。建议新增只读 `GET /v1/study/statistics`，保留现有 `/study/overview`、取卡和评分契约。沿用 `EAST_EIGHT`，一次请求只取一次当前时间，按北京时间零点划分日期，起点计入、终点不计入。
2. 按 [learning_cards](../../docker/pg/init-scripts/001_learning.sql) 的 `student_id`、`created_at` 统计建卡。按 [review_logs](../../docker/pg/init-scripts/002_review.sql) 的 `card_id` 关联本人卡片，用 `review_time`、`rating`、`duration_ms` 统计评分。分别聚合，防止一张卡多次评分导致建卡数膨胀。退班、删班后保留个人历史，无需新增表。
3. 同卡评分两次算两次复习。耗时先累加毫秒再格式化，页面标为「复习用时」。它记录从展示卡片到提交评分的耗时，不含阅读任务计时。全量统计直接查日志，单卡复习记录接口只返回最近五条。
4. 在 [api.ts](../../web/src/services/api.ts) 补类型与请求，在 `/study` 现有概览下展示。保留「开始学习」入口，统计加载或失败不阻塞取卡。刷新和结束学习返回时更新统计。复用 Ant Design 和 [study.css](../../web/src/pages/study/study.css)。
5. 扩展[后端隔离库测试](../../server/tests/v1/study/test_study_api.py)和[浏览器测试](../../web/tests/study.test.mjs)。覆盖空数据、仅建卡、同卡多次评分、超过五次评分、跨学生隔离、北京时间零点和七天边界、失败重试及评分后刷新。先测桌面再测窄屏，检查键盘、字号与间距。同步[接口约定](api.md#个人学习与复习接口)、[复习说明](review.md)和[验收清单](manual-acceptance.md)。

### 已完成的单卡复习记录

[PR #13](https://github.com/ZadenYip/vibe/pull/13) 已合并到 `feature/reading-tasks`，合并提交为 `004cb1d`。后续本地业务提交 `fcf7ebd` 已实现[按义项查看复习记录](review.md#查看当前义项的复习记录)，交接时尚未推送。

学生翻面后点击「复习记录」，可查看当前阶段、累计评分次数、到期时间和最近五次评分。只读接口使用已有的学习卡和复习日志，无需数据库迁移。手工验证见[统一清单](manual-acceptance.md)的 D2、D4 和 E5。

### 班级新增学习释义总数

依据[数量口径与展示](workflow.md#数量口径与展示)。学生在班级详情看到**本人首次从该班级加入学习的义项总数**。教师继续查看每个任务的学生统计。当前范围不含释义明细、搜索或「我的词库」。

- 从登录会话取得学生 ID，沿用有效班级和在班成员校验。通过 `learning_cards.source_task_id = reading_tasks.id` 关联，按学生和来源任务的 `class_id` 统计卡片。首次来源在[建卡逻辑](../../server/src/v1/reading_tasks/learning.py)中已保存，无需新建计数表。
- 同一学生重复加入同一义项，跨任务、跨班级都只计首次来源。不同义项分别计数。查词、原句问答、生成例句和评分不改变累计数。无记录显示 0，翻页不影响总数。
- 例如学生甲在 A 班任务 1 加入 `bank`「河岸」，又在任务 2 和 B 班重复加入，A 班仍为 1，B 班为 0。在 B 班首次加入「银行」后，两个班各为 1。学生乙的计数独立。

[学生任务列表](api.md#任务列表与教师统计)顶层返回 `myClassNewSenseCount`，每项仍有 `myStats.newSenseCount`。教师响应不变。[班级详情](../../web/src/pages/classes/ClassPage.tsx)在班名旁展示「我在本班累计新增 X 个释义」，从阅读页返回时重新查询。手工检查见[统一清单](manual-acceptance.md)的 C6、E5、G1 和 G2。

## 恢复现场

先读 [AGENTS.md](../../AGENTS.md) 和 [DESIGN.md](../../DESIGN.md)，在仓库根目录核对现场。

```powershell
git status -sb
git log --oneline origin/feature/reading-tasks..HEAD
git log -8 --oneline
git diff --stat
```

继续使用本地 `feature/reading-tasks`。先确认含 `fcf7ebd`，不要用远端旧版本覆盖本地进度。旧功能分支已清理，无需重建。保留用户对 `.gitignore` 中 `tmp/` 的修改，不暂存该文件、本机 `.env`、临时截图、词库或毕业设计材料。

| 开发时的分支（按依赖顺序） | 已完成的工作 |
| --- | --- |
| `feature/reading-tasks` | `9029774`，功能集成目标。已含教师任务、学生阅读、计时、查词建卡、复习、邀请及词典导入器 |
| `feature/student-leave-class` | `51c4e29`，退班保留个人卡片和历史统计 |
| `feature/teacher-delete-class` | `36a0da9`，所属教师删班，旧邀请失效，个人卡片保留 |
| `feature/reading-sentence-qa` | `a5899b5`，[原句问答](api.md#原句问答) |
| `feature/sense-examples` | `29a53d9`，[简单例句](review.md#按义项生成简单例句)。`9c80d4e`，统一验收清单 |
| `feature/invite-student-registration` | `d7ebee9`，[学生注册与邀请入班](api.md#学生注册与邀请入班)，注册后保留邀请码，学生确认才入班 |
| `feature/class-sense-count` | `78a3223`，学生班级累计新增释义数，跨任务、跨班级按首次来源计数 |

远端为 `ZadenYip/vibe`，本地目录仍为 `exit-127`。上表保留开发时的分支名供追溯，分支清理后可通过提交号查看改动。保持 `main` 不变。

## 后续顺序

1. 先做[学生个人学习统计](#下一步学生个人学习统计)。班级累计数和单卡复习记录已开发。
2. 演示部署暂缓。独立的 `feature/compose-demo` 和草稿 [PR #7](https://github.com/ZadenYip/vibe/pull/7) 保留。
3. [完整词典导入器](../../server/scripts/import_dictionary.py)已完成。文件离线校验通过，含 67,984 个词条、73,208 个词性、99,244 个释义和 129,186 条例句。实际数据库试运行与正式导入待做，按[导入指南](dictionary-import.md)先用独立空库，核对 RN 样例。早期 `plan` 分支提到验证后整理 seed SQL，现有导入流程使用 JSONL，是否另交付 seed SQL 待定。
4. 模型由用户指定。[server/.env.example](../../server/.env.example) 中 `OPENAI_MODEL`、`OPENAI_BASE_URL`、`OPENAI_API_KEY` 均留空，缺一项不调用模型。已有库启用例句前需执行 [003_generated_examples.sql](../../docker/pg/init-scripts/003_generated_examples.sql)，开发库尚未迁移。默认开启 `EXAMPLES_REVIEW`。不擅自发送真实文章或更改本机配置。

### 待联调验收

由用户按[统一清单](manual-acceptance.md)集中验收，现有 38 项。重点检查邀请注册与重入、阅读计时和计数、单卡连续学习、按义项查看复习记录、真实问答、生成例句的义项与难度、轮换和个人重新生成。退班与删班放在最后，只删除本轮临时班级。接口与异常边界见[补充检查](acceptance.md)。

本地「阅读测试班」使用 [teacher01 / student01](../../docker/pg/init-scripts/example.sql)，初始密码均为 `123456`。本机已有 [bank 和 river 演示词条](../../docker/pg/demo/reading.sql)，不要重复导入或覆盖。验收新计数时优先从邀请注册新学生，避免旧卡影响结果。

## 验证记录

以下是已完成的分批验证，未进行真实模型或前后端完整联调。

- 后端认证、班级、阅读、学习与词典测试合计 187 项通过。集成测试使用 Docker Testcontainers 的 PostgreSQL 和 Redis，模型请求用模拟响应。已覆盖跨任务与跨班去重、同词多义、学生隔离、分页、退班重入及复习记录的只读查询和排序。
- 前端构建与相关 Oxlint 通过，保留已有大包警告。Chromium 使用模拟接口，先测 1440px 再测 320px。串行回归 33 个场景通过，含加载失败重试、键盘翻页、加入学习后返回列表刷新及复习记录切换。并行运行曾出现弹窗超时，建议串行复跑。
- 前端使用 Ant Design React 6.7.4 和图标 6.3.4，简体中文及主题由 [ConfigProvider](../../web/src/main.tsx) 配置。按项目规范复查键盘、加载、空状态、错误反馈、文字至少 12px 和间距。

以下命令从仓库根目录运行。前端浏览器测试读取本地构建，后端集成测试需要 Docker，会启动隔离容器。

```powershell
pnpm --dir web build
pnpm --dir web exec node --test --test-concurrency=1 tests/study.test.mjs tests/questions.test.mjs tests/invitations.test.mjs tests/classes.test.mjs
Push-Location server
.\.venv\Scripts\python.exe -m pytest -o addopts= -q --tb=short tests/v1/reading_tasks tests/v1/study tests/test_import_dictionary.py
.\.venv\Scripts\python.exe -m pytest -o addopts= -q --tb=short tests/v1/auth tests/v1/classes
Pop-Location
git diff --check
```

## 前端运行与演示部署

- 本地 Vite 将 `/v1`、`/healthz` 代理至 8000。Windows 下使用带 `--reload` 的启动命令，见[环境准备](manual-acceptance.md#开始前)。未经明确要求，不代启动或重启前后端，不导入真实词库或修改开发库。
- 独立分支 `feature/compose-demo`（`2343735`）包含 API、Web 与 Nginx 配置，[PR #7](https://github.com/ZadenYip/vibe/pull/7) 保持草稿。按该分支的 `docs/reading-tasks/demo.md` 使用 `demo` profile。尚需补齐模型环境变量传递、核对数据库初始化，并实测代理、登录会话及直接刷新 `/join-class?invite_code=...` 和 `/study/review`。
