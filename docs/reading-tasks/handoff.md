# 阅读任务交接

[模块总览](../reading-tasks.md) · [统一手工验收清单](manual-acceptance.md) · [接口约定](api.md)

## 本轮交接

**2026-12-21 · 教师注册和词形还原优化已实现，下一步做班级成员管理。** [需求核对与后续开发](requirements-review.md)记录任务书八项功能和开题报告重点用例。演示部署暂缓，手工验收留到最后统一进行。

先按[恢复现场](#恢复现场)核对本地进度，再看[班级接口](../../server/src/v1/classes/classes-api.md)、[学生退班逻辑](../../server/src/v1/classes/services/student.py)和[班级详情](../../web/src/pages/classes/ClassPage.tsx)。教师目前能看人数和任务统计，尚无独立的班级成员名单。任务书要求成员管理，具体操作见[建议范围](requirements-review.md#后续功能与范围)。

下次可直接发送下面这段话。

> 请读 docs/reading-tasks/handoff.md 和 docs/reading-tasks/requirements-review.md，在 feature/reading-tasks 继续开发班级成员管理。优先实现所属教师查看成员、搜索和移除确认，保留个人卡片与历史统计，核对重入和权限边界，完成自动化测试和文档。暂不导入真实词库、不改开发库、不做演示部署。

### 师生注册

[普通注册](api.md#师生注册与邀请入班)默认学生，可选择教师。从加入班级页进入时只能注册学生，保留邀请码并等待确认。复用现有注册接口，成功后校验账号 ID 与角色，未能确认时清空密码并提示登录。教师通过「我的班级」可直接建班。[前端测试](../../web/tests/invitations.test.mjs)覆盖键盘选择、重复 ID、提交中锁定和角色不符。手工检查见[清单 A0–A3c](manual-acceptance.md)。

### 词形还原与候选义项

[查词接口](api.md#查词与建卡实现)一次匹配原词和不同的原形。双命中时原词位于顶层，原形在 `lemmaEntry`。单命中和未命中沿用原响应。浮窗分组展示，「查看原形」可跳转，问答仍使用选中的原文。用隔离库验证了从 `ran` 选 `run` 的「经营」义、跨文章去重和独立建卡。完整词库下的手工验证见[清单 E7](manual-acceptance.md)。

### 学生个人学习统计

本地提交 `264b754` 已在[学习概览](../../web/src/pages/study/StudyPage.tsx)加入[今日学习、累计学习、近七天趋势和评分分布](review.md#个人学习统计)，保留待学队列和「开始学习」入口。

- [只读接口](api.md#个人学习统计) `GET /v1/study/statistics` 按登录学生查询，复用学习卡和复习日志，无需迁移。[后端](../../server/src/v1/study/router.py)以北京时间零点划分日期，分别计算首次建卡和每次成功评分，学习天数按两类活动日期去重。退班、删班保留统计。
- [页面](../../web/src/pages/study/StudyStats.tsx)独立加载统计，失败可重试。刷新、结束学习或取到空卡返回时重新查询。手工验证见[统一清单](manual-acceptance.md)的 D5、F6 和 G1。

### 已完成的单卡复习记录

[PR #13](https://github.com/ZadenYip/vibe/pull/13) 已合并到 `feature/reading-tasks`，合并提交为 `004cb1d`。后续提交 `fcf7ebd` 已实现[按义项查看复习记录](review.md#查看当前义项的复习记录)。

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

以 `feature/reading-tasks` 为集成分支，先用上面的命令核对当前分支、未提交改动及与远端跟踪分支的差异。近期业务提交依次为 `fcf7ebd`（单卡复习记录）、`264b754`（个人学习统计）、`3f58a1a`（原词与原形分组）和 `820ee23`（教师注册）。不要用旧版本覆盖本地进度。保留用户对 `.gitignore` 中 `tmp/` 的修改，不暂存该文件、本机 `.env`、临时截图、词库或毕业设计材料。

| 开发时的分支（按依赖顺序） | 已完成的工作 |
| --- | --- |
| `feature/reading-tasks` | `9029774`，功能集成目标。已含教师任务、学生阅读、计时、查词建卡、复习、邀请及词典导入器 |
| `feature/student-leave-class` | `51c4e29`，退班保留个人卡片和历史统计 |
| `feature/teacher-delete-class` | `36a0da9`，所属教师删班，旧邀请失效，个人卡片保留 |
| `feature/reading-sentence-qa` | `a5899b5`，[原句问答](api.md#原句问答) |
| `feature/sense-examples` | `29a53d9`，[简单例句](review.md#按义项生成简单例句)。`9c80d4e`，统一验收清单 |
| `feature/invite-student-registration` | `d7ebee9`，[学生注册与邀请入班](api.md#师生注册与邀请入班)，注册后保留邀请码，学生确认才入班 |
| `feature/class-sense-count` | `78a3223`，学生班级累计新增释义数，跨任务、跨班级按首次来源计数 |

远端为 `ZadenYip/vibe`，本地目录仍为 `exit-127`。上表保留开发时的分支名供追溯，分支清理后可通过提交号查看改动。保持 `main` 不变。

## 后续顺序

1. 先做[班级成员管理](requirements-review.md#后续功能与范围)，核对名单、搜索、移除和重入规则。
2. 「我的词库」为可选扩展，具体范围待定。
3. [完整词典导入器](../../server/scripts/import_dictionary.py)已完成。文件离线校验通过，含 67,984 个词条、73,208 个词性、99,244 个释义和 129,186 条例句。实际数据库试运行与正式导入待做，按[导入指南](dictionary-import.md)先用独立空库，核对 RN 样例。早期 `plan` 分支提到验证后整理 seed SQL，现有导入流程使用 JSONL，是否另交付 seed SQL 待定。
4. 模型由用户指定。[server/.env.example](../../server/.env.example) 中 `OPENAI_MODEL`、`OPENAI_BASE_URL`、`OPENAI_API_KEY` 均留空，缺一项不调用模型。已有库启用例句前需执行 [003_generated_examples.sql](../../docker/pg/init-scripts/003_generated_examples.sql)，开发库尚未迁移。默认开启 `EXAMPLES_REVIEW`。不擅自发送真实文章或更改本机配置。
5. 按[开题报告重点用例](requirements-review.md#联调与论文材料)保留联调证据，集中完成手工验收。演示部署暂缓，保留独立的 `feature/compose-demo` 和草稿 [PR #7](https://github.com/ZadenYip/vibe/pull/7)。

### 待联调验收

由用户按[统一清单](manual-acceptance.md)集中验收，现有 42 项。重点检查教师注册与建班、邀请注册与重入、阅读计时和计数、原词与原形、单卡连续学习、个人学习统计、按义项查看复习记录、真实问答、生成例句的义项与难度、轮换和个人重新生成。退班与删班放在最后，只删除本轮临时班级。接口与异常边界见[补充检查](acceptance.md)。

本地「阅读测试班」使用 [teacher01 / student01](../../docker/pg/init-scripts/example.sql)，初始密码均为 `123456`。本机已有 [bank 和 river 演示词条](../../docker/pg/demo/reading.sql)，不要重复导入或覆盖。验收新计数时优先从邀请注册新学生，避免旧卡影响结果。

## 验证记录

以下是已完成的分批验证，未进行真实模型或前后端完整联调。

- 后端认证、班级、阅读、学习与词典测试合计 196 项通过。集成测试使用 Docker Testcontainers 的 PostgreSQL 和 Redis，模型请求用模拟响应。已覆盖师生注册后的账号与会话角色、建班权限、双词条查词计数、跨文章建卡与评分保留、个人统计、学生隔离、北京时间边界以及退班和删班后的历史保留。
- 前端构建与相关 Oxlint 通过，保留已有大包警告。Chromium 使用模拟接口，先测 1440px 再测 390px 和 320px。串行回归 47 个场景全部通过（含 4 个父测试共 51 项），覆盖教师注册与建班、邀请注册、双词条跳转、原句问答、选义建卡和学习统计刷新。邀请注册的会话恢复场景曾等待登录按钮超时，提交按钮增加明确的无障碍名称后完整回归通过。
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
