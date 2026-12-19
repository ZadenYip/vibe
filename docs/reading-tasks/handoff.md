# 阅读任务交接

## 本轮交接

### 2026-12-20 下次从这里开始

**下一步推进大模型辅助学习，先明确阅读原句问答的接口和回退规则。** 学生退出班级和教师删除班级已实现。用户希望优先推进新功能，避免把验收清单当作全部开发计划。

- 退班分支为 `feature/student-leave-class`，删班分支为 `feature/teacher-delete-class`，按此顺序合入 `feature/reading-tasks`。开始前检查分支及 PR 状态。原样保留用户在 `.gitignore` 增加的 `tmp/`，不要提交本机词库、临时截图或毕业设计材料。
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

## 待开发功能

| 功能 | 已有依据 | 还缺什么 |
| --- | --- | --- |
| 阅读原句问答 | 本地开题材料中的语境辅助设想 | 目前只有划词查词和原句高亮。需约定原句与上下文范围、模型调用、权限和失败处理，再实现问答。 |
| 按所选义项生成例句 | 本地开题材料中的例句生成设想 | 当前[复习约定](review.md#复习卡片内容)直接使用词典例句。引入生成例句前需确认保存方式、触发时机和展示规则。 |

两项大模型功能的背景见本机 `graduation-work/英语词义学习系统-开题报告写作指南.md`。它们还没有确定的接口契约。先梳理输入、权限、模型配置与失败回退，保留已有词典查词、按释义建卡和 FSRS 复习流程。

## Ant Design 迁移

- 先读 [AGENTS.md](../../AGENTS.md) 和 [DESIGN.md](../../DESIGN.md)。[main.tsx](../../web/src/main.tsx) 的 ConfigProvider 统一简体中文和主题，公共反馈、分页、发布确认放在 [ui.tsx](../../web/src/components/common/ui.tsx)。旧设计变量文件已移除。
- 已安装 antd 6.7.4 和 @ant-design/icons 6.3.4。若在新环境恢复依赖，在 web 目录使用 pnpm install --frozen-lockfile。导航已改到顶部，学生从「学习」入口进入。各业务页面按路由加载。
- 本地模拟数据下检查过创建班级弹窗、桌面及窄屏阅读布局、仅一张当日学习卡的入口。下次重点复核真实登录、创建班级、草稿发布确认、词典切换与评分。不要把模拟页面验证当作真实接口验收。

## 恢复现场

1. 在仓库根目录阅读 [AGENTS.md](../../AGENTS.md)，运行 `git status -sb`、`git log -5 --oneline` 和 `git diff --stat`。从 `feature/reading-tasks` 切出独立分支，按功能提交。
2. 前端先读 [DESIGN.md](../../DESIGN.md)，先验桌面再验窄屏。文字至少 12px，间距用 4px 或 6px 的倍数。检查键盘、加载、空状态和错误反馈。

## 后续顺序

### 待联调验收

**第一件事：确认新版普通队列能连续学习。** 用户若已开始验收，优先处理反馈。取卡顺序和零点边界已有离线测试，浏览器流程仍需联调。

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
