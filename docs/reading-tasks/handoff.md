# 阅读任务交接

[模块总览](../reading-tasks.md) · [用户验收指南](user-acceptance.md) · [47 项手工清单](manual-acceptance.md) · [接口约定](api.md) · [恢复现场](#恢复现场) · [验证记录](#验证记录)

## 本轮交接

**2026-12-29 · 手工验收中。** 当前在 `feat/single-study-example`，最近的功能提交为 `0d7ce63`。**先留在这个分支验收。** 本机开发库已升级为单句约束，交接时 `main` 仍是三句后端，直接切回去会导致新例句无法写入，旧后端也读不了新单句记录。

### 下一步只做一张卡

沿用学生端「阅读测试班」的 `bank` 任务。用户最后展示的是「银行」卡的正反面，英文为 `The bank lent my parents money to buy a small home.`，翻面后 `bank` 和「银行」均高亮。截图拍于单句改动前。用户随后回复「ok」并要求交接，未提供新版截图。不要把真实生成、重新生成或评分记成已通过。

1. 先看用户新截图。若还在学习页，刷新后点「查看答案」，**先别评分，也别立即重新生成**。正面只显示一句英文，高亮目标词。翻面时英文不移动，译文紧跟下方。没有「AI 简单例句」标签和「查看更多例句」按钮。点「查看词典例句」，确认词典英文和中文均为普通文本。没有 AI 例句时仍可展开多条词典例句。
2. 打开「复习记录」，记下原句、译文、评分次数和到期时间。按 [AI2](user-acceptance.md#接入真实-ai-才做) 验证个人重新生成。成功时仅换一句，失败保留旧句，评分和到期时间均不变。若要核对第二名学生的共享例句，点击前先按[清单 E3](manual-acceptance.md#shared-examples)准备。真实模型调用可能计费。
3. 再继续评分。评分后同卡仍用同一句，只有主动重新生成成功才更换。没有待学卡就先看学习概览或阅读页，不重置进度。旧账号已有历史数据，按实际操作核对，别套用新账号的精确计数。

### 仓库与合并顺序

仓库 `ZadenYip/vibe`。以下为交接时核对的状态，文档提交会使当前分支的 HEAD 前移。恢复时先复查远端。

| PR | 状态与内容 |
| --- | --- |
| [#14](https://github.com/ZadenYip/vibe/pull/14) 和 [#15](https://github.com/ZadenYip/vibe/pull/15) | 已合并。`main` 与 `origin/main` 均为 `ef50b8c`。原长期集成分支已结束。浏览器标题随角色切换，班级卡片去掉重复标签，人数、班级说明和学生个人累计移至「班级信息」。 |
| [#16](https://github.com/ZadenYip/vibe/pull/16) | 开放，`fix/study-statistics-tip` → `main`，`cb2e80f`。统计说明收进标题旁的 ⓘ，四张卡片分隔线保留。另一个提交移除了学习卡的「AI 简单例句」标签。 |
| [#17](https://github.com/ZadenYip/vibe/pull/17) | 开放，`feat/single-study-example` → `main`。包含 #16 的两个提交，新增单句生成、复核、存储、取卡和展示，以及旧库升级脚本。 |
| [#7](https://github.com/ZadenYip/vibe/pull/7) | 部署草稿继续暂缓，目标仍为 `feature/reading-tasks`。保留相关分支。 |

准备合并时，建议先用保留提交历史的方式合并 #16，再复核 #17 的差异、检查状态和 HEAD 后合并 #17。**两项都完成前保持本机运行单句版本。** 最后核对远端、快进本地 `main`，后续问题从最新主线开短期分支。交接本身未执行合并。

### 单句数据库升级已完成

用户授权修改本机开发库的例句数量约束。已在隔离库验证后，对本机 Compose 的 `pg` 服务、`read` 库执行 [004_single_example.sql](../../docker/pg/migrations/004_single_example.sql)。**本机不要重复执行。**

- 新约束 `ck_generated_examples_single` 要求新增或替换的 JSONB 数组长度为 1。`NOT VALID` 表示不追溯校验旧行，仍会校验新写入。升级前后都是 2 张卡、2 条评分记录和 1 组旧三句，未删数据。旧记录固定读取第一句，无需重新生成。
- 新库由 [003_generated_examples.sql](../../docker/pg/init-scripts/003_generated_examples.sql) 直接创建单句约束。其他旧库按[环境准备 P1](manual-acceptance.md#开始前)核对后处理。接口字段 `generatedExamples` 继续用数组，返回零或一句。首次建卡可复用共享例句，手动重新生成仅替换当前学生的个人例句。
- 用户只要求高亮 AI 生成的英文目标词和对应译词。词典例句不高亮，阅读页原句选区高亮不变。不要恢复已撤回的 `6cf1916`。

### 已见截图与后续复验

- 学生班级页的角色标题和「班级信息」入口已获用户确认。学生与教师截图的同一任务均显示阅读 3 分 1 秒、查词 4 次、新增 2 个释义。教师「在班学生汇总」已去掉分隔线，桌面内边距 24px，窄屏 16px。教师筛选和成员变更仍按清单核对。
- 12 月 29 日的学习概览截图显示总卡 2、新卡 1、已到期 0、今日可继续 0。12 月 27 日新增 2、复习 2 次，均评「记住了」，累计用时 1 分 58 秒。这是当时的快照。回到概览时可复验 ⓘ 的悬停、键盘聚焦和触屏点按。
- [09–10 查词](user-acceptance.md#阅读与建卡)核对英美音标、词性分组及「已加入」。[08 原句问答](user-acceptance.md#阅读与建卡)选 `bank of the river`，追问「为什么不是银行？」，核对上下文、粗体、换行和关闭后清空。学习卡音标间距仅讨论过，未确认要改。
- [验收记录](user-acceptance.md#验收记录)尚未逐项填写。自动化结果与用户本人确认分开记录。

### 本轮改动与判断依据

| 已推送提交 | 变更和排查入口 |
| --- | --- |
| `fd11aad` | [近七天趋势](../../web/src/pages/study/StudyStats.tsx)只改表头底色，跟随 Ant Design 容器背景。绿条是新增义项，蓝条是复习次数。两列共用七天内最大的单日数值作为满格，最小分母为 1。最大值为 2 时，新增 1 显示半条，复习 2 显示整条。条长反映相对数量，与目标完成率无关。 |
| `8fb6d1c` | [AI 例句](../../web/src/pages/study/ReviewExamples.tsx)翻面后，英文 `targetForm` 和中文对应词使用同一高亮样式。[生成与复核](../../server/src/v1/study/simple_examples.py)支持可选的 [`targetTranslation`](api.md#生成简单例句)，例如 `banks` 对应「两岸」。无标注时用当前义项的中文释义匹配，仅在能唯一定位时高亮。无需迁移或批量重生成。 |
| `beb614e` | [查词浮窗](../../web/src/pages/reading-tasks/DictionaryText.tsx)英美音标同行，间隔 16px。仅有一种时只显示已有项。 |
| `92fef73` | [查词测试](../../web/tests/questions.test.mjs)等待浮窗获得焦点再测量，失败后也清理浮窗。缩放动画中可能量到不足 4px 的间距，页面最终间距仍为 4px。 |

### 后续顺序

1. 复验后按[用户验收指南](user-acceptance.md)未完成的编号继续。真实模型仍需人工检查「银行」「河岸」两个义项的例句和回答依据。区分首次生成、复用共享例句和个人重新生成，看到缓存不能证明发生了新调用。
2. 精确核对首次建卡和统计时用新学生和临时班级。多查一次词会多计一次，已建卡的同一义项不会重复计入。按[完整清单](manual-acceptance.md)补验成员管理、统计筛选、词形还原、评分后例句保持不变、窄屏和失败重试。两份清单的计数前提不同。
3. 退班、重入和删班放最后。还需复测就保留班级和邀请。只在用户确认后删除本轮临时班，保留原有「阅读测试班」。问题记录应包含步骤、时间、视口、实际结果和脱敏截图。

### 新会话从哪里开始

> 读 docs/reading-tasks/handoff.md，继续陪我验收。先查 #16、#17 和当前分支，保留现有服务和本地改动。开发库已升级为单句，不要重复迁移或切回三句后端。优先看我的截图，从 bank「银行」卡翻面继续，先别评分。我问原因时先解释，确认要改后再逐项修复、测试、提交、推送并核对远端。

## 恢复现场

先读 [AGENTS.md](../../AGENTS.md) 和 [DESIGN.md](../../DESIGN.md)。用户使用 **Git Bash**，以下命令均从仓库根目录执行。

```bash
git status -sb
git diff --stat
git diff --cached --stat
git fetch origin
gh pr list --state open --json number,headRefName,baseRefName,isDraft
git rev-list --left-right --count @{upstream}...HEAD
git rev-list --left-right --count origin/main...HEAD
git log -6 --oneline --decorate
```

- 保留用户未暂存的 `.gitignore` 和未跟踪的 `.vscode/`。只暂存本项文件，避开 `.env`、`tmp/`、词典和毕业设计材料。保持 `main` 和其他分支不变。
- 合入主线后，有确认要修的问题时从 `origin/main` 新建短期分支。提交前检查 `git diff --cached --check` 和待提交文件。确认当前为修复分支后用 `git push -u origin HEAD`，核对 `git rev-parse HEAD` 与 `git ls-remote origin "refs/heads/$(git branch --show-current)"` 的提交号。后续 PR 以 `main` 为目标。
- 前端沿用 Ant Design React、简体中文和[共享主题](../../web/src/main.tsx)。先查桌面，再查 390px、320px，覆盖键盘、加载、空状态、错误、间距和溢出。文字至少 12px，自定义间距取 4px 或 6px 的倍数。

### 当前配置和约定

- **本机服务**　保留用户当前运行的服务、开发库和模型配置。未经明确要求不启动或重启开发服务，不写开发库、不清卷。换库时按[环境准备 P1](manual-acceptance.md#开始前)核对 `generated_examples` 表和单句数量约束，即使关闭模型也需要此表。取卡用无请求体的 `POST /v1/study:draw`。
- **模型**　此前本机配置为 AixHan、`gpt-6.2-sol`、中度推理和例句复核。问答、生成和复核共用[模型配置](../../server/src/infra/chat.py)。真实调用可能计费，默认用模拟响应。密钥留在本机 `server/.env`，不抄入文档、日志或提交。
- **词典**　已向用户提供 Git Bash 导入命令并验证过本机 PostgreSQL 连接。助手未执行导入，用户随后已展示 `bank`、`run` 词条。当前库的四表总量未核实，不能据此判断完整导入状态。`tmp/dictionary.jsonl` 以往离线校验为 67,984 个词条、73,208 个词性、99,244 个释义、129,186 条例句。需要时按[导入指南](dictionary-import.md)核对，勿重复导入演示词条或完整词库。
- **范围**　[任务书八项基本功能](requirements-review.md#八项功能对照)均有实现。独立「我的词库」、编辑班级信息、暂停或删除卡片、打卡等不列入本轮验收。演示部署暂缓。

## 验证记录

下表是分批运行的结果，按改动列出。自动化通过不代替用户手工验收。生成、复核和原句问答使用模拟响应，未验证真实模型质量、真实手机或部署代理。

| 验证范围 | 结果 | 本机证据 |
| --- | --- | --- |
| `0d7ce63` 单句复习 | 后端 219 项、学习页 24 项、师生联调 3 项通过。已验证旧三句兼容、拒绝多句写入、翻面位置、失败重试和评分后保留同一句 | [师生主流程联调](#师生主流程联调) |
| `cb2e80f` 学习页 | 学习页 24 项通过。统计说明支持悬停、键盘和模拟触屏，例句标签已移除 | `tmp/study-tip-<宽度>.png` |
| `d83ab7f` 班级信息 | 前端 73 项、师生联调 3 项通过。人数和学生个人累计移入弹窗 | `tmp/class-info-<角色>-<宽度>-opened.png` |
| `fd11aad` 学习页 | 回到该版本后重新构建，学习页 23 项通过。表头 12px、下边线 1px，三档宽度均与卡片底色一致 | `tmp/trend-headers-<宽度>.png` |
| `8fb6d1c` AI 例句译词 | 学习页 23 项、后端学习模块 66 项、师生联调 3 项通过。覆盖有无标注、重复译词、失败重试及旧请求返回 | `tmp/translation-bank-<宽度>.png` 和下方联调记录 |
| `beb614e` 查词浮窗 | 查词及问答 21 项通过。另测双音标、单音标、无音标和超长音标 | `tmp/bank-phonetics-<宽度>.png` |
| `92fef73` 浮窗测量 | 学习与查词问答合计 43 项通过。三档宽度各测 8 次，双语例句间距均为 4px | [查词与问答测试](../../web/tests/questions.test.mjs) |

2026-12-29 在 `9fcf958` 上进行合并前回归。前端构建通过，四组测试共 72 项通过（班级 11、邀请 17、问答 21、学习 23）。后端 215 项通过，另跑师生联调 3 项通过。仍有 Oxlint 的 Fast Refresh 提示、构建包体积及后端测试警告。

### 师生主流程联调

2026-12-29 单句改动后复跑。Chromium 中教师、学生使用独立会话，依次验证 1440×900、390×640、320×640。浏览器通过真实 Cookie 访问临时 FastAPI，PostgreSQL 和 Redis 使用隔离容器，每轮仅预置 [bank 和 river](../../docker/pg/demo/reading.sql)。

- 教师注册、建班、邀请。学生从链接注册，错误暗号后可重试。教师刷新恢复草稿，发布后学生才看到任务。
- 学生从第二个 `bank` 打开词典并追问，返回后加入「河岸」。重查时该义项显示禁用的「已加入」，「银行」仍可加入。
- 只有一句生成例句，翻面后高亮「河岸」，保留「查看词典例句」入口。评分「很轻松」后只有一张卡和一条 4 分日志。三轮阅读时长均为 30 秒，每轮查词 2 次、新增 1 个释义，页面与数据库一致。教师筛选「无记录」后名单为空。

每个宽度在 `tmp/reading-flow/<宽度>/` 有 9 张截图及 `result.json`。翻面看 `07-review.png`，学习概览看 `08-overview.png`。复跑会覆盖同名文件，上一轮联调已另存 `tmp/reading-flow-before-single-example-20261229-225317/`。临时账号不能用于手工验收。

### 四个重点场景

以下是[开题报告重点用例](requirements-review.md#联调与论文材料)的历史证据。卡片编号、评分用时和到期时间只代表单次运行。[学习接口回归](../../server/tests/v1/study/test_study_api.py)覆盖前三项。

#### 同词不同义分别评分

`ff40daf` · `read` 的「攻读」和「解读」各建一张卡，分别评 4 分和 1 分。两条日志各属一张卡，评分和到期时间互不影响，概览两档各占 50%。见 `tmp/independent-1224.json` 和同前缀截图。

#### 跨文章重复加入同一义项

`0aa0df0` · 两篇文章重复加入 `read`「攻读」，保留首篇来源、到期时间和唯一评分日志。两篇各查词一次，新增分别为 1、0。另测 `ran` 与 `run` 共享「经营」义。见 `tmp/duplicate-1224.json` 和同前缀截图。

#### 例句生成超时重试

`3909e82` · 模拟超时返回 503，旧个人例句仍可用。同卡重试成功后替换例句，调度和评分日志未变。切卡后旧响应不会覆盖新卡。见[学习页测试](../../web/tests/study.test.mjs)、`tmp/timeout-1224.json` 和同前缀截图。

#### 长文问答返回原位

`edb27fa` · 短语直问和词典提问两种入口，分别在回答后、等待中和按 Esc 关闭，三种宽度共 18 个组合通过。核对了重复文本、非 BMP 字符偏移、原句位置和返回词典不重复计数。见 `tmp/qa-return-<宽度>.png`。

### 复跑命令

前端测试读取本地构建，需要项目依赖和 Playwright Chromium。后端集成测试需要 Docker。按改动选择命令，师生联调需要实际等待阅读心跳。

```bash
pnpm --dir web build
pnpm --dir web test:study
pnpm --dir web test:questions
(cd server && ./.venv/Scripts/python.exe -m pytest -o addopts= -q --tb=short tests/v1/study)
(cd server && ./.venv/Scripts/python.exe -m pytest -o addopts= -q --tb=short tests/reading_flow.py)
```

[联调入口](../../server/tests/reading_flow.py)创建隔离环境并核对数据库，[浏览器脚本](../../web/tests/reading-flow.mjs)操作页面并保存截图。后端默认全量测试用 `tests` 替换 `tests/v1/study`，师生联调需单独指定文件。前端其余两组用 `pnpm --dir web test:invites` 和 `pnpm --dir web test:classes`。

## 其他验收入口

### 个人资料与昵称

[个人资料](api.md#个人资料与昵称)允许师生修改昵称，去掉首尾空白后为 1–16 个字符。可重名，登录 ID 和角色不变。教师重新查询名单和统计后核对新昵称，见清单 A6。

### 任务标题搜索与返回

[班级详情](../../web/src/pages/classes/ClassPage.tsx)按已发布任务标题筛选后分页。阅读、草稿、编辑和统计页的[返回链接](../../web/src/pages/reading-tasks/taskListLocation.ts)保留原搜索词和任务页码。班级累计数不随筛选变化，见清单 B4。

### 班级成员管理

所属教师可在[成员弹窗](../../web/src/pages/classes/ClassMembers.tsx)按昵称或登录 ID 搜索、取消或确认移除。用同名学生和跨班学生核对只移除指定关系。刷新后失去原班任务权限，已打开窗口按[计时规则](timing.md)处理。重入后恢复历史统计，名单不重复，见清单 A5、G0。

### 任务学情汇总

[教师统计页](../../web/src/pages/reading-tasks/StatsPage.tsx)按全班在班学生汇总，不受分页和筛选影响。有历史记录的已退班学生另列。查词或建卡也会产生记录，不能据此判定读完，见清单 C8、G0。

### 班级新增学习释义总数

[班级累计](workflow.md#数量口径与展示)按学生和义项的首次来源计算。跨任务、跨班级重复加入同一义项只计首次，不同义项分别计数。查词、问答、生成例句和评分不增加此数，见清单 C6、E5、G1、G2。

### 师生注册

[普通注册](api.md#师生注册与邀请入班)默认学生，可选教师。邀请链接只允许注册学生，保留邀请码，确认后入班。登录和注册要求 8–16 位密码，旧库短密码账号可改用新注册账号验收，见清单 A0–A3c。

### 词形还原与候选义项

[查词](api.md#查词与建卡实现)双命中时原词在顶层，原形放在 `lemmaEntry`，按当前学生和释义 ID 返回 `inLearning`。问答仍使用原文选区。临时对话带最近 10 轮成功问答，关闭清空。每名学生每分钟最多 10 次提问，限流与上下文轮数分开计算，见[原句问答](api.md#原句问答)。

### 学生个人学习统计

[个人统计](review.md#个人学习统计)按北京时间零点切日，建卡和成功评分都计入学习天数，同日去重。复习次数按成功评分次数计算。退班、删班保留个人统计，见清单 D5、F6、G1。

### 已完成的单卡复习记录

翻面后打开[复习记录](review.md#查看当前义项的复习记录)，查看当前义项的阶段、累计评分次数、到期时间和最近五次评分，见清单 D2、D4、E5。

### 前端运行与演示部署

本机 Vite 将 `/v1` 和 `/healthz` 代理到 8000。运行方式见[前端说明](../../web/README.md)、[后端说明](../../server/README.md)及[环境准备](manual-acceptance.md#开始前)。演示部署单独保留在 `feature/compose-demo`（[PR #7](https://github.com/ZadenYip/vibe/pull/7)），恢复时再核对模型变量、数据库初始化、代理、登录会话和深链接刷新。

更早的分支快照、逐次回归数字和原始操作记录可用 `git show fd11aad:docs/reading-tasks/handoff.md` 查阅。
