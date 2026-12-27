# 阅读任务交接

[模块总览](../reading-tasks.md) · [用户验收指南](user-acceptance.md) · [47 项手工清单](manual-acceptance.md) · [接口约定](api.md) · [恢复现场](#恢复现场) · [验证记录](#验证记录)

## 本轮交接

**2026-12-28 · 手工验收中。** 仓库 `ZadenYip/vibe`，集成分支 `feature/reading-tasks`。本次整理前，本地和远端均为 `fd11aad`，所有保留的功能改动均已推送。用户已试用查词、问答、学习卡和统计，修复后的体验仍待本人复验。[验收记录](user-acceptance.md#验收记录)尚未填写，不能据此推断哪些步骤已通过。

**用户已明确，学习卡只高亮 AI 生成的例句。** 词典例句的英文、译文都保留普通文本。截图中 “Thompson Stables are running three horses in the next race.” 属于词典例句，`running` 没有加粗符合预期。扩展到词典例句的本地提交 `6cf1916` 已撤回，从未推送，无需恢复或补推。阅读页选词时的原句高亮保持不变。

### 下次验收从哪里继续

优先看用户新发的截图或反馈。用户询问某个现象的原因时，先解释当前行为和依据。确认要改的内容后再动代码，每个问题单独复现、修复、验证、提交、推送并核对远端。

沿用已有学生、班级和文章。有待学卡就从第 12 步继续，**翻面后先别评分**。没有待学卡时先看学习概览或回到阅读页，无需重置进度。

| 验收入口 | 操作和预期 |
| --- | --- |
| [12、AI1 · 学习卡](user-acceptance.md#复习与统计) | 选标有「AI 简单例句」的卡。正面例句只见英文，点「查看答案」后首句不移动，译文紧跟英文。「银行」卡上的 `bank account` 译为「银行账户」时只高亮「银行」。展开三句逐句核对，再点「查看词典例句」确认词典例句未高亮。词性、释义和复习记录仍在下方。 |
| [AI2 · 重新生成](user-acceptance.md#接入真实-ai-才做) | 先保存首批三句和复习记录，再点「重新生成例句」。核对新例句的义项、对应译词、难度和译文。失败应保留旧句，评分次数与到期时间不变。要比较两名学生的共享与个人例句，先按[清单 E3](manual-acceptance.md#shared-examples)准备。 |
| [16 · 学习概览](user-acceptance.md#继续评分) | 「近七天趋势」的日期、新增义项、复习次数三列表头应与卡片同色，保留下分隔线。刚跨过北京时间零点时，前一天的数据应留在对应日期，按实际建卡和评分日期核对。 |
| [09–10 · 查词](user-acceptance.md#阅读与建卡) | 查 `bank` 看英、美音标同行。查 `run` 看词性分框、释义分隔和例句英上中下。重查已建卡的释义应显示禁用的「已加入」，同词其他释义仍能加入。 |
| [08 · 原句问答](user-acceptance.md#阅读与建卡) | 选第二个 `bank` 所在的 `bank of the river`，核对回答是否用原文解释「河岸」。追问「为什么不是银行？」检查上下文、粗体和换行。关闭后在同一句重开，对话应为空。 |

### 本轮改动与判断依据

| 已推送提交 | 变更和排查入口 |
| --- | --- |
| `fd11aad` | [近七天趋势](../../web/src/pages/study/StudyStats.tsx)只改表头底色，跟随 Ant Design 容器背景。绿条是新增义项，蓝条是复习次数。两列共用七天内最大的单日数值作为满格，最小分母为 1。最大值为 2 时，新增 1 显示半条，复习 2 显示整条。条长反映相对数量，与目标完成率无关。 |
| `8fb6d1c` | [AI 例句](../../web/src/pages/study/ReviewExamples.tsx)翻面后，英文 `targetForm` 和中文对应词使用同一高亮样式。[生成与复核](../../server/src/v1/study/simple_examples.py)支持可选的 [`targetTranslation`](api.md#生成简单例句)，例如 `banks` 对应「两岸」。无标注时用当前义项的中文释义匹配，仅在能唯一定位时高亮。无需迁移或批量重生成。 |
| `beb614e` | [查词浮窗](../../web/src/pages/reading-tasks/DictionaryText.tsx)英美音标同行，间隔 16px。仅有一种时只显示已有项。 |
| `92fef73` | [查词测试](../../web/tests/questions.test.mjs)等待浮窗获得焦点再测量，失败后也清理浮窗。缩放动画中可能量到不足 4px 的间距，页面最终间距仍为 4px。 |

### 后续顺序

1. 复验后按[用户验收指南](user-acceptance.md)未完成的编号继续。真实模型仍需人工检查「银行」「河岸」两组例句和回答依据。区分首次生成、复用共享例句和个人重新生成，看到缓存不能证明发生了新调用。
2. 精确核对首次建卡和统计时用新学生和临时班级。多查一次词会多计一次，已建卡的同一义项不会重复计入。按[完整清单](manual-acceptance.md)补验成员管理、统计筛选、词形还原、评分轮换、窄屏和失败重试。两份清单的计数前提不同。
3. 退班、重入和删班放最后。还需复测就保留班级和邀请。只在用户确认后删除本轮临时班，保留原有「阅读测试班」。问题记录应包含步骤、时间、视口、实际结果和脱敏截图。

### 新会话从哪里开始

> 读 docs/reading-tasks/handoff.md，在 feature/reading-tasks 继续陪我手工验收。我问原因时先解释。对确认要修的问题逐项复现、修复、验证、提交、推送并核对远端。只高亮 AI 例句，词典例句保持原样。保留本地改动和服务，不改开发库、词库或模型配置。

## 恢复现场

先读 [AGENTS.md](../../AGENTS.md) 和 [DESIGN.md](../../DESIGN.md)。用户使用 **Git Bash**，以下命令均从仓库根目录执行。

```bash
git status -sb
git diff --stat
git diff --cached --stat
git fetch origin
git rev-list --left-right --count origin/feature/reading-tasks...HEAD
git log -6 --oneline --decorate
```

- 保留用户未暂存的 `.gitignore` 和未跟踪的 `.vscode/`。只暂存本项文件，避开 `.env`、`tmp/`、词典和毕业设计材料。保持 `main` 和其他分支不变。
- 提交前检查 `git diff --cached --check` 和待提交文件。提交后用 `git push origin feature/reading-tasks`，核对 `git rev-parse HEAD` 与 `git ls-remote origin refs/heads/feature/reading-tasks` 的提交号。
- 前端沿用 Ant Design React、简体中文和[共享主题](../../web/src/main.tsx)。先查桌面，再查 390px、320px，覆盖键盘、加载、空状态、错误、间距和溢出。文字至少 12px，自定义间距取 4px 或 6px 的倍数。

### 当前配置和约定

- **本机服务**　保留用户当前运行的服务、开发库和模型配置。未经明确要求不启动或重启开发服务，不写开发库、不清卷。换库时按[环境准备 P1](manual-acceptance.md#开始前)核对 `generated_examples` 表，即使关闭模型也需要此表。取卡用无请求体的 `POST /v1/study:draw`。
- **模型**　此前本机配置为 AixHan、`gpt-6.2-sol`、中度推理和例句复核。问答、生成和复核共用[模型配置](../../server/src/infra/chat.py)。真实调用可能计费，默认用模拟响应。密钥留在本机 `server/.env`，不抄入文档、日志或提交。
- **词典**　已向用户提供 Git Bash 导入命令并验证过本机 PostgreSQL 连接。助手未执行导入，用户随后已展示 `bank`、`run` 词条。当前库的四表总量未核实，不能据此判断完整导入状态。`tmp/dictionary.jsonl` 以往离线校验为 67,984 个词条、73,208 个词性、99,244 个释义、129,186 条例句。需要时按[导入指南](dictionary-import.md)核对，勿重复导入演示词条或完整词库。
- **范围**　[任务书八项基本功能](requirements-review.md#八项功能对照)均有实现。独立「我的词库」、编辑班级信息、暂停或删除卡片、打卡等不列入本轮验收。演示部署暂缓。

## 验证记录

下表是分批运行的结果，按改动列出。自动化通过不代替用户手工验收。生成、复核和原句问答使用模拟响应，未验证真实模型质量、真实手机或部署代理。

| 验证范围 | 结果 | 本机证据 |
| --- | --- | --- |
| `fd11aad` 学习页 | 回到该版本后重新构建，学习页 23 项通过。表头 12px、下边线 1px，三档宽度均与卡片底色一致 | `tmp/trend-headers-<宽度>.png` |
| `8fb6d1c` AI 例句译词 | 学习页 23 项、后端学习模块 66 项、师生联调 3 项通过。覆盖有无标注、重复译词、失败重试及旧请求返回 | `tmp/translation-bank-<宽度>.png` 和下方联调记录 |
| `beb614e` 查词浮窗 | 查词及问答 21 项通过。另测双音标、单音标、无音标和超长音标 | `tmp/bank-phonetics-<宽度>.png` |
| `92fef73` 浮窗测量 | 学习与查词问答合计 43 项通过。三档宽度各测 8 次，双语例句间距均为 4px | [查词与问答测试](../../web/tests/questions.test.mjs) |

本轮相关文件的 Oxlint 和前端构建通过，保留原有构建包体积及后端弃用警告。上次全量回归属于历史版本，勿将旧总数记为当前版本的全量结果。

### 师生主流程联调

2026-12-27 复跑。Chromium 中教师、学生使用独立会话，依次验证 1440×900、390×640、320×640。浏览器通过真实 Cookie 访问临时 FastAPI，PostgreSQL 和 Redis 使用隔离容器，每轮仅预置 [bank 和 river](../../docker/pg/demo/reading.sql)。

- 教师注册、建班、邀请。学生从链接注册，错误暗号后可重试。教师刷新恢复草稿，发布后学生才看到任务。
- 学生从第二个 `bank` 打开词典并追问，返回后加入「河岸」。重查时该义项显示禁用的「已加入」，「银行」仍可加入。
- 翻面展开三句，依次高亮「河岸」「两岸」「河岸」。评分「很轻松」后只有一张卡和一条 4 分日志。三轮页面与数据库均为阅读 30 秒、查词 2 次、新增 1 个释义，教师筛选「无记录」后名单为空。

每个宽度在 `tmp/reading-flow/<宽度>/` 有 9 张截图及 `result.json`。翻面看 `07-review.png`，学习概览看 `08-overview.png`。这些文件生成于趋势表头修改前，最新表头看上表独立截图。复跑会覆盖同名文件，旧版联调已另存 `tmp/reading-flow-before-translation-1227/`。临时账号不能用于手工验收。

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
