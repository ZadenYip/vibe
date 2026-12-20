# 阅读任务交接

[模块总览](../reading-tasks.md) · [统一手工验收清单](manual-acceptance.md) · [接口约定](api.md)

## 本轮交接

**2026-12-20 · 下次先实现学生端「班级新增学习释义总数」。** 这项已写入原规划，当前只完成了任务级计数。本轮只整理交接，累计数尚未实现。用户希望先继续开发，手工验收留到最后统一进行。

### 班级新增学习释义总数

依据[数量口径与展示](workflow.md#数量口径与展示)。学生在班级详情看到**本人首次从该班级加入学习的义项总数**。教师继续查看每个任务的学生统计。当前范围不含释义明细、搜索或「我的词库」。

- 从登录会话取得学生 ID，沿用有效班级和在班成员校验。通过 `learning_cards.source_task_id = reading_tasks.id` 关联，按学生和来源任务的 `class_id` 统计卡片。首次来源在[建卡逻辑](../../server/src/v1/reading_tasks/learning.py)中已保存，无需新建计数表。
- 同一学生重复加入同一义项，跨任务、跨班级都只计首次来源。不同义项分别计数。查词、原句问答、生成例句和评分不改变累计数。无记录显示 0，翻页不影响总数。
- 例如学生甲在 A 班任务 1 加入 `bank`「河岸」，又在任务 2 和 B 班重复加入，A 班仍为 1，B 班为 0。在 B 班首次加入「银行」后，两个班各为 1。学生乙的计数独立。

**建议实现路径**（接口字段名和页面位置尚未定稿）

1. 在[任务查询仓储](../../server/src/v1/reading_tasks/repo.py)增加聚合查询，在 [ReadingTaskQuerySvc.list_tasks](../../server/src/v1/reading_tasks/services/common.py) 完成授权后仅为学生查询。可将总数放在学生任务列表响应顶层，保留[现有每项的 myStats.newSenseCount](../../server/src/v1/reading_tasks/schemas.py)和教师响应结构。避免只累加当前页的 10 条任务。
2. 同步 [api.ts](../../web/src/services/api.ts) 和 [ClassPage.tsx](../../web/src/pages/classes/ClassPage.tsx)，在学生班级标题附近展示「我在本班累计新增 X 个释义」。加入学习后返回任务列表应看到最新值。
3. 用隔离库覆盖零值、跨任务去重、跨班来源、同词多义、学生隔离、跨页一致、退班不可访问和重入保留。浏览器先桌面后窄屏，核对师生差异和返回刷新。实现时同步[接口文档](api.md#任务列表与教师统计)，在[手工清单](manual-acceptance.md)的 C6、E5、G2 附近补检查项。

## 恢复现场

先读 [AGENTS.md](../../AGENTS.md) 和 [DESIGN.md](../../DESIGN.md)，在仓库根目录核对现场。

```powershell
git status -sb
git log -8 --oneline
git diff --stat
```

整理交接时位于 `feature/invite-student-registration`，最近业务提交为 `d7ebee9`。新功能从包含下列全部改动的最新提交切分支。保留用户对 `.gitignore` 中 `tmp/` 的修改，不暂存该文件、本机 `.env`、临时截图、词库或毕业设计材料。

| 本地分支（按依赖顺序） | 已完成的工作 |
| --- | --- |
| `feature/reading-tasks` | `9029774`，功能集成目标。已含教师任务、学生阅读、计时、查词建卡、复习、邀请及词典导入器 |
| `feature/student-leave-class` | `51c4e29`，退班保留个人卡片和历史统计 |
| `feature/teacher-delete-class` | `36a0da9`，所属教师删班，旧邀请失效，个人卡片保留 |
| `feature/reading-sentence-qa` | `a5899b5`，[原句问答](api.md#原句问答) |
| `feature/sense-examples` | `29a53d9`，[简单例句](review.md#按义项生成简单例句)。`9c80d4e`，统一验收清单 |
| `feature/invite-student-registration` | `d7ebee9`，[学生注册与邀请入班](api.md#学生注册与邀请入班)，注册后保留邀请码，学生确认才入班 |

最近五个功能分支尚未推送、创建 PR 或合入集成分支。远端为 `ZadenYip/vibe`，本地目录仍为 `exit-127`。远端写入待用户明确确认，操作前重新核对分支和 PR 状态，保持 `main` 不变。

## 后续顺序

1. 先补齐班级累计数。另有一处文档差异：[阅读计时](timing.md)仍写「阅读要求」弹窗，[现行布局](../../DESIGN.md)采用右栏展示，窄屏改为单栏。后续按现行设计同步说明。
2. 获准后按上表顺序整合功能分支。再处理独立的 Compose 演示分支，见下方部署说明。
3. [完整词典导入器](../../server/scripts/import_dictionary.py)已完成。文件离线校验通过，含 67,984 个词条、73,208 个词性、99,244 个释义和 129,186 条例句。实际数据库试运行与正式导入待做，按[导入指南](dictionary-import.md)先用独立空库，核对 RN 样例。早期 `plan` 分支提到验证后整理 seed SQL，现有导入流程使用 JSONL，是否另交付 seed SQL 待定。
4. 模型由用户指定。[server/.env.example](../../server/.env.example) 中 `OPENAI_MODEL`、`OPENAI_BASE_URL`、`OPENAI_API_KEY` 均留空，缺一项不调用模型。已有库启用例句前需执行 [003_generated_examples.sql](../../docker/pg/init-scripts/003_generated_examples.sql)，开发库尚未迁移。默认开启 `EXAMPLES_REVIEW`。不擅自发送真实文章或更改本机配置。

### 待联调验收

由用户按[统一清单](manual-acceptance.md)集中验收，现有 37 项。重点检查邀请注册与重入、阅读计时和计数、仅剩一张今日学习卡时连续学习、真实问答、生成例句的义项与难度、轮换和个人重新生成。退班与删班放在最后，只删除本轮临时班级。接口与异常边界见[补充检查](acceptance.md)。

本地「阅读测试班」使用 [teacher01 / student01](../../docker/pg/init-scripts/example.sql)，初始密码均为 `123456`。本机已有 [bank 和 river 演示词条](../../docker/pg/demo/reading.sql)，不要重复导入或覆盖。验收新计数时优先从邀请注册新学生，避免旧卡影响结果。

## 验证记录

以下是已完成的分批验证，未进行真实模型或前后端完整联调。

- 注册分支的认证与班级测试 79 项通过，其中 65 项依赖 Docker Testcontainers 的 PostgreSQL 和 Redis，14 项不依赖容器。例句分支的词典、阅读与学习测试 105 项通过。临时容器已回收，模型请求用模拟响应。
- 前端构建与相关 Oxlint 通过，保留已有大包警告。Chromium 使用模拟接口，先测 1440px 再测 320px。邀请专项 11 项通过，含在串行回归的 29 个场景内。并行运行曾出现弹窗超时，建议串行复跑。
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
