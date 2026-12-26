# 阅读任务交接

[模块总览](../reading-tasks.md) · [用户验收指南](user-acceptance.md) · [统一手工验收清单](manual-acceptance.md) · [接口约定](api.md)

## 本轮交接

**2026-12-26 · 用户正在手工验收。** 最新功能提交为 `feature/reading-tasks` 上的 `c3d9098`，已推送并核对远端。用户已实际试用原句问答、查词和学习卡，反馈的界面问题已修复，修改后的体验仍待用户复验。暂不扩展功能，下一次根据用户反馈复现和修复。

### 下次验收从哪里继续

有现成班级、文章和卡片就沿用。优先复测下表，之后按[用户验收指南](user-acceptance.md)中未完成的编号继续。用户未给出完整通过清单，不要代勾。

| 顺序 | 操作与预期 | 最近一次相关验证 |
| --- | --- | --- |
| 1 · 学习卡，第 12 步 | 取一张有例句的卡，记住英文首句的位置，点「查看答案」。首句不移动，译文紧跟英文。词性、释义和复习记录在例句区下方。先别评分，便于刷新复测。 | `c3d9098` 学习页 22 项通过，1440、390、320px 均比对翻面前后坐标 |
| 2 · 查词，第 09–10 步 | 选有多个词性和释义的词，如 `run`。词性分框，释义之间有细线，例句按英文在上、中文在下排列。重查已建卡的释义应显示禁用的「已加入」，其他释义可单独加入。 | `537b186` 查词及问答 21 项通过，含三档宽度和 8 条例句 |
| 3 · 原句问答，第 08 步 | 在原句中问词义，再问「你从哪里看出来的？」。核对上下文、粗体和换行。关闭后在同一句重开，应看不到上次对话。 | `fa0d44b` 后端问答 11 项、前端问答 18 项通过，覆盖 10 轮边界 |

上述测试分批运行，模型响应使用模拟数据。真实回答和例句的质量由用户继续判断。若复测前已评分，卡片可能尚未到期，可用另一张待学卡检查布局。核对首次建卡和统计时再用新学生。额外查词也会计数。

### 当前配置和约定

- 本机已配置 AixHan、`gpt-6.2-sol`、中度推理和例句复核。原句问答、生成和复核共用 [LangChain 模型配置](../../server/src/infra/chat.py)。密钥仅放在本地 `server/.env`，不要复制到文档或提交。
- 临时对话只在弹窗内显示。追问时前端附上最近 **10 轮**成功问答，关闭后清空。项目后端不保存对话正文。每名学生每分钟最多 10 次提问，和上下文轮数是两个独立限制。
- 工作区中的 `.gitignore` 改动和未跟踪的 `.vscode/` 均为用户本地内容。只暂存本项文件。词库和部署继续后置，无需为了复验重新导入或清库。

### 此前交接记录

**2026-12-26 · 原句问答改为临时对话。** 桌面和窄屏均保留原句及选区高亮，支持连续追问和 Markdown 排版。只在当前弹窗中保存问答，追问请求最多携带最近 10 轮成功问答，关闭后清空。不涉及数据库迁移。拉取后在前端安装锁文件中的 `react-markdown` 依赖，前后端一起更新。手工复测见[用户验收第 08 步](user-acceptance.md)。

**2026-12-25 · 再次查词会显示已加入状态。** 查词按当前学生和释义 ID 返回 `inLearning`，原词和原形均适用。跨文章、跨班级和刷新后重查时，已有卡片显示禁用的「已加入」。同词其他释义和其他学生互不影响。沿用现有卡片唯一约束，无需迁移或重新导入词典。前后端需同时更新。

后端默认测试 206 项通过，补强跨班和原形断言后重跑相关 2 项通过。前端构建、改动文件的 Oxlint、查词问答 15 项及下方三档师生联调通过。手工复测见[用户验收指南](user-acceptance.md)第 9、10、14 步。

**2026-12-24 · 开发范围已收齐，下一阶段是验收。** [任务书八项基本功能](requirements-review.md#八项功能对照)均有实现。开题报告四个重点场景和师生主流程已通过自动化验证。真实模型效果、完整词库及用户手工验收尚未确认。

**12 月 24 日清理后的验收基线为 `5f70743`。** 后端默认测试 206 项、前端模拟接口测试 61 项、师生联调 1440、390、320px 三项全部通过。前端构建和后端依赖锁检查通过。Oxlint 仍提示 `AuthContext.tsx` 同时导出组件和 Hook。联调使用隔离库和模拟模型，开发库未改动。

- `e605b71` 统一取卡，不再传 `mode`。已有库先按[环境准备 P1](manual-acceptance.md#开始前)核对例句表，缺表需要补 003。未配置模型仍可用词典例句。
- `a6851f4` 登录与注册统一要求 8–16 位密码，移除重复角色查询，修正认证错误模型并精简依赖。新库演示账号初始密码为 `12345678`。已有库的短密码账号无法登录，请新注册师生账号验收。
- `5f70743` 草稿的 `publishTime` 固定为空，发布后才有时间。取卡始终返回例句数组和生成开关。前后端启动与测试命令见[前端说明](../../web/README.md)和[后端说明](../../server/README.md)。

**此前交接基线**为 `feature/reading-tasks` 的 `7fe2816`，已推送并核对远端。后续文档提交不改变这次联调结果。仓库为 `ZadenYip/vibe`，本地目录为 `exit-127`。工作区里用户给 `.gitignore` 添加的 `tmp/` 保持未暂存。

**12 月 24 日验收前复查。** 在 `cc6f030` 上重跑[后端默认测试集](#验证记录)，207 项全部通过，未跳过。可按[用户验收指南](user-acceptance.md)开始基础验收，首次评分前先检查窄屏按钮。

| 已推送提交 | 可直接复查的结果 |
| --- | --- |
| `7fe2816` | [师生主流程](#师生主流程联调)在 1440、390、320px 下均通过。前端另有 61 项模拟接口测试通过 |
| `ff40daf` | [同词不同义分别评分](#同词不同义分别评分)互不影响。后端学习模块最终回归 60 项通过 |
| `0aa0df0` | [跨文章重复加入](#跨文章重复加入同一义项)保留首篇来源、到期时间和评分日志 |
| `3909e82` | [例句超时重试](#例句生成超时重试)保留进度，切卡后旧响应未覆盖新卡 |
| `edb27fa` | [长文问答](#长文问答返回原位)两种入口、三种关闭方式、三种宽度共 18 个组合通过 |

本机打开 `tmp/reading-flow/README.md` 可查看 27 张截图和 3 份数据库对照记录。文件未上传，复跑会覆盖同名证据。测试结束后临时服务和容器已退出，截图中的测试账号和班级不会出现在手工验收环境里。

### 新会话从哪里开始

1. 先按[恢复现场](#恢复现场)核对当前分支和用户改动。只处理报告要求及验收中可复现的问题。每项单独验证、按文件暂存、提交并推送到同名分支，用 `git ls-remote origin refs/heads/feature/reading-tasks` 对照 `git rev-parse HEAD`。
2. 先查看用户的[验收记录](user-acceptance.md#验收记录)，从反馈的页面和操作复现。优先用模拟接口或隔离库。保留用户当前服务、开发库和模型配置，真实模型调用可能计费。
3. 真实模型联调时核对第二个 `bank` 的原句及解释依据，分别抽查「河岸」「银行」的三条例句和译文。区分首次生成、复用共享例句和个人重生成，记录失败样本。下方自动化脚本会替换模型调用，即使本机已有模型配置也无法验证真实回答。
4. 用户继续按[用户验收指南](user-acceptance.md)核对主流程，集中验收时再按[完整清单](manual-acceptance.md)记录通过、失败和待验。两份文档的人数和计数基准不同，避免用已评分的账号重测首次建卡。保留失败时的步骤、截图与时间，修复后复测。词库后置，演示部署暂缓。

#### 师生主流程联调

2026-12-26 使用两套独立的 Chromium 会话，先测 1440×900，再测 390×640、320×640。每轮从空的测试库开始，仅预置 [bank 和 river 演示词条](../../docker/pg/demo/reading.sql)。浏览器读取本地构建，使用真实 Cookie 访问临时回环端口上的 FastAPI。PostgreSQL 和 Redis 使用 Testcontainers。原句问答、生成和复核在模型调用处返回模拟结果。

| 操作 | 实测结果 |
| --- | --- |
| 教师注册、建班并生成带暗号的邀请，学生从邀请链接注册 | 保留邀请码，暗号错误时提示重试，输入正确暗号后入班 |
| 教师填写并自动保存草稿，刷新页面，再确认发布 | 恢复原正文。学生在发布前看不到任务，发布后可查看要求。开始阅读前不显示正文 |
| 学生选中第二句的 `bank`，从词典提问，关闭问答后将「河岸」加入学习 | 问答使用第二句及正确上文，追问「为什么不是银行？」时附上第一轮问答。关闭后重新查词，「河岸」显示「已加入」且按钮禁用，「银行」仍可加入。前台阅读收到页面定时发送的心跳 |
| 学生查看简单例句、翻面、展开三句并评分「很轻松」 | 只有一张「河岸」卡和一条 4 分日志。卡片来源、评分用时、到期时间及例句批次已核对 |
| 教师刷新任务统计，再切到「无记录」 | 学生从无记录变为有记录。三个宽度下，师生页面与数据库均为阅读 30 秒、查词 2 次、新增 1 个释义。无记录筛选结果为空 |

三轮联调全部通过。每轮都核对了师生页面计数和数据库的学习卡、阅读统计及评分记录。

**复跑方式。** 已安装项目依赖和 Playwright Chromium、Docker 可用时，从项目根目录运行。该测试需等待浏览器实际发送心跳，每种宽度约需 30 秒以上，需显式指定测试文件。

```powershell
pnpm --dir web build
pnpm --dir web exec oxlint tests/reading-flow.mjs
Push-Location server
.\.venv\Scripts\python.exe -m pytest -o addopts= -q --tb=short tests/reading_flow.py
Pop-Location
```

[pytest 入口](../../server/tests/reading_flow.py)负责隔离环境、模型替身和数据库核对。[浏览器脚本](../../web/tests/reading-flow.mjs)操作师生页面并保存证据。每种宽度的 9 张截图及 `result.json` 在本机 `tmp/reading-flow/<宽度>/`，同宽度复跑会覆盖。手工验收单仍保留空框。未验证真实模型回答质量、完整词库、真实移动设备或部署代理。

#### 同词不同义分别评分

沿用[跨文章测试](#跨文章重复加入同一义项)的浏览器和隔离库方式，重新初始化数据。从 “I read law at a small college.” 选「攻读」，再从 “We read the signs on the way home.” 选「解读」。两张卡都建好后依次翻面评分，每次只应更新所评卡片。

| 义项 | 卡片 ID | 评分 | 实测到期时间（UTC） | 评分日志 |
| --- | --- | --- | --- | --- |
| 攻读 | 10000 | 4 很轻松 | 2026-12-30 14:39:54.379 | 1 条，237 ms |
| 解读 | 10001 | 1 忘记了 | 2026-12-24 14:40:54.644 | 1 条，172 ms |

比较每次评分前后的数据库快照，另一张卡的调度未变。第二次评分没有改写第一条日志。学习概览显示 2 张卡、累计评分 2 次，两档各占 50%。本机证据为 `tmp/independent-1224.json` 和 `tmp/independent-1224-*.png`。调度时间是单次结果，不作为固定间隔。

[接口回归](../../server/tests/v1/study/test_study_api.py) `test_same_word_senses_have_independent_schedules_and_logs` 还核对了独立取卡、两张卡的复习记录及学生评分分布。加入该用例后，后端 `tests/v1/study` 最终回归 60 项全部通过，保留弃用警告。

#### 跨文章重复加入同一义项

使用 1440px Chromium 读取本地构建，将页面请求经进程内 ASGI 测试客户端交给 FastAPI。使用已登录测试学生、临时 PostgreSQL 与 Redis、测试词条。操作走实际接口，未启动开发服务。截图和数据库快照仅存于本机 `tmp/`，不提交。以下记录中的 ID 和时间是本次实测值，重新运行时会变化。

1. 从 College life 的 “I read law at a small college.” 选 `read` 的「攻读」义，加入学习并评分「很轻松」。再从 Life in London 的 “We both read law in London.” 加入相同义项。预期保留首次来源、卡片和评分进度。
2. 实测两次加入均返回 204。始终只有卡片 10000，义项 2，来源文章和任务均为 1。重复加入前后到期时间均为 `2027-01-01 14:38:05.215 UTC`，评分 4 的日志仅一条。班级页累计新增 1，两篇各查词 1 次，分别新增 1、0，与数据库一致。见 `tmp/duplicate-1224.json` 和 `tmp/duplicate-1224-*.png`。
3. [接口回归](../../server/tests/v1/study/test_study_api.py) 的 `test_exact_and_lemma_share_one_lookup_and_preserve_sense_across_articles` 另测从 `ran` 和 `run` 加入同一「经营」义。新增重复加入后的独立检查，再加入「跑」义。相关 3 项测试通过。

#### 例句生成超时重试

- [后端测试](../../server/tests/v1/study/test_study_api.py) `test_regeneration_timeout_then_retry_preserves_progress` 在隔离 PostgreSQL 和 Redis 中先建卡、评分并保存个人例句。模拟模型抛出 `TimeoutError` 后接口返回 503，仍读到原个人例句。用同一张卡立即重试，成功保存新例句，再读时按原评分次数轮换。两次操作后学习卡整行（含 ID 和到期时间）、唯一一条评分日志及复习记录接口结果均与操作前一致。
- [浏览器测试](../../web/tests/study.test.mjs) 用模拟接口先测 1440px，再测 390px、320px。503 后及重试等待中仍显示三条旧例句。键盘重试成功后清除错误、显示三条新例句，未取新卡或提交评分。另测在生成中评分，从 `bank`「河岸」切到「银行」，在新卡显示后才放回旧请求，核对新卡例句和译文未被覆盖。
- 根目录运行 `pnpm --dir web build`、`pnpm --dir web exec oxlint tests/study.test.mjs` 和 `pnpm --dir web test:study`，前端 18 个子测试及父测试共 19 项通过。在 `server` 运行 `.\.venv\Scripts\python.exe -m pytest -o addopts= -q --tb=short tests/v1/study`，59 项通过。保留大包和弃用警告。未修改业务代码，未实测真实模型超时时长。
- 另用上述 Chromium 与 ASGI 方式串联验证新卡，只有模型返回值和超时用模拟。超时后保留「攻读」的原例句，重试成功后增加个人批次，卡片不变、没有新增评分日志。见 `tmp/timeout-1224.json` 和 `tmp/timeout-1224-*.png`。

#### 长文问答返回原位

2026-12-22 在 [questions.test.mjs](../../web/tests/questions.test.mjs) 加入长文中段回归。正文多处出现 `bank of the river`，中段目标句为 “We stopped on the bank of the river to watch the boats.”。前文含非 BMP 字符，用于区分浏览器 UTF-16 偏移与接口的 Unicode 码点偏移。

- 先测 1440px，再测 390px、320px。每种宽度分别选短语直接提问、选 `bank` 从词典提问，覆盖回答后关闭、等待中关闭、Esc，共 18 个组合。请求的原句、选中文字和起始偏移均正确。打开和关闭时原句可见且距视口顶部的位置不变，词典返回原词条且没有重复查词。
- 最初用 Playwright 的 `locator.click()` 时，事件记录显示正文在问答按钮收到 `pointerdown` 前已滚动。改为等浮窗获得焦点后按按钮可见坐标点击，未复现应用跳页。测试独立保存原句 Range，允许关闭后清除选区。未改业务代码。
- 根目录运行 `pnpm --dir web build`、`pnpm --dir web exec oxlint tests/questions.test.mjs` 和 `pnpm --dir web test:questions`。构建保留原有大包警告，问答 13 个子测试及父测试共 14 项通过。模拟接口，未调用模型或数据库。返回词典截图在本机 `tmp/qa-return-{1440,390,320}.png`，不提交。

### 剩余工作和边界

| 状态 | 事项 |
| --- | --- |
| 已留证 | [四个重点用例](requirements-review.md#联调与论文材料)的自动化结果见上文。本地截图与快照不含真实模型输出 |
| 已联调 | [师生主流程](#师生主流程联调)使用实际前后端接口，AI 响应使用模拟 |
| 验收中 | 用户已试用真实问答和例句。继续核对回答依据、例句义项与译文，按[47 项手工清单](manual-acceptance.md)补验 |
| 后置 | 完整词典导入器已离线校验。当前开发库的导入范围本轮未核实。「我的词库」独立页面尚未开发，属于可选扩展。演示部署暂缓 |
| 不列为必做 | 任务书要求班级创建、加入、退出和成员管理，均已实现。任务书和修改版开题报告均未明确要求编辑班级名称或简介。暂停或删除卡片、打卡也不列入当前任务 |

**新会话可直接发送**

> 请读 docs/reading-tasks/handoff.md，在 feature/reading-tasks 继续验收。师生主流程和四个重点场景已通过自动化测试，AI 使用模拟响应。仅处理报告范围内的问题，我会继续手工验收，词库后置。保留 .gitignore 和 .vscode/，不动开发库、本机模型配置和真实词库，不做部署。每完成一项就验证、独立提交、推送并核对远端。

## 个人资料与昵称

师生从顶部导航打开[个人资料弹窗](../../web/src/pages/auth/ProfileButton.tsx)，查看登录 ID 和角色，修改本人昵称。昵称可重名，去掉首尾空白后为 1–16 个字符。教师重新查询班级名单或任务统计时即可看到新昵称，个人卡片和历史记录仍按原用户 ID 归属。

[资料接口](api.md#个人资料与昵称)使用现有登录会话和 `users.nickname` 字段。`/auth/me` 响应保持不变，无需迁移数据库。手工检查见[清单 A6](manual-acceptance.md)。

## 任务标题搜索与返回

师生在[班级详情](../../web/src/pages/classes/ClassPage.tsx)搜索已发布任务，按标题筛选后分页。[接口](api.md#任务列表与教师统计)沿用班级权限，班级累计数与筛选无关。[返回链接](../../web/src/pages/reading-tasks/taskListLocation.ts)区分任务列表页码与统计名单页码，阅读、草稿、编辑和统计页均能返回原列表。无需迁移数据库。手工检查见[清单 B4](manual-acceptance.md)。

## 任务学情汇总

教师在已发布任务旁打开「查看统计」，可刷新、分页并按记录状态筛选。[统计页](../../web/src/pages/reading-tasks/StatsPage.tsx)在桌面显示表格，在窄屏按学生展示卡片。链接保留筛选和页码。

[统计接口](api.md#任务列表与教师统计)按在班学生汇总，不受分页和筛选影响。查词或建卡也会产生记录，不能据此判断已读完。退班后历史记录单列，重入后重新计入汇总。无需迁移数据库。手工检查见[清单 C8、G0](manual-acceptance.md)。

## 班级成员管理

任务书第 1 项的[成员管理](requirements-review.md#后续功能与范围)已实现。所属教师从班级详情点击「班级成员」，无需先建任务。接口字段和示例见[班级 API](../../server/src/v1/classes/classes-api.md#9-查看班级成员)。

### 实现与测试

1. **权限和名单测试。** 参照[班级接口](../../server/src/v1/classes/classes-api.md)与[路由测试](../../server/tests/v1/classes/test_classes_router.py)。用两位教师、两个班和同名学生构造场景。即使班级尚无任务，所属教师也能看到当前学生。学生、其他教师均不能查询或移除成员，已删除班级不可操作。
2. **独立查询在班成员。** 从[教师路由](../../server/src/v1/classes/teacher_router.py)进入[教师服务](../../server/src/v1/classes/services/teacher.py)。按[表结构](../../docker/pg/init-scripts/000_schema.sql)关联 `class_members` 与 `users`，按昵称或登录 ID 搜索，按昵称和学生 ID 升序，每页 10 人。班级详情的 `member_count` 仍表示全班在班人数。[任务统计页](../../web/src/pages/reading-tasks/StatsPage.tsx)还会展示有历史记录的已退班学生，不能用它充当当前名单。
3. **只移除指定关系。** 参考[学生退班](../../server/src/v1/classes/services/student.py)，在同一事务内用[班级仓储](../../server/src/v1/classes/repo.py)的 `lock_owned_active_class` 核对当前教师与有效班级，再用 `delete_membership` 按班级和学生 ID 删除关系。目标已退班或重复移除均返回 204。
4. **从教师班级详情进入。** 在[前端 API](../../web/src/services/api.ts)和[班级详情](../../web/src/pages/classes/ClassPage.tsx)接入[成员弹窗](../../web/src/pages/classes/ClassMembers.tsx)。参照[退班与删班弹窗](../../web/src/pages/classes/ClassRemoval.tsx)展示班名、目标昵称和登录 ID，支持取消和防重复提交。成功后留在本班，刷新名单和人数，若末页已空则回到最后一个有效页。

### 怎样验收

| 场景 | 预期结果 |
| --- | --- |
| 学生甲同时在 A、B 两班，A 班还有同名学生 | 教师取消后名单不变。确认从 A 班移除甲后，A 班人数减一，同名学生和 B 班成员关系不变 |
| 甲已在 A 班阅读、建卡并评分 | 移除后无法重新进入 A 班任务。个人卡片和复习记录保留，原任务统计仍可见并标记 `hasLeftClass` |
| 移除时甲已打开阅读页 | 沿用[现有计时规则](timing.md)，有效的原窗口仍可心跳，刷新或新开窗口时重新校验权限 |
| 甲凭有效邀请重新加入 A 班 | 沿用入班校验，恢复原统计，取消已退班标记，名单不重复。失效邀请或错误暗号不能入班 |

后端补齐[班级测试](../../server/tests/v1/classes/)和[退班、重入与心跳回归](../../server/tests/v1/study/test_study_api.py)。前端扩展[班级浏览器测试](../../web/tests/classes.test.mjs)，覆盖键盘操作、加载、空班、无搜索结果、失败重试和取消确认。手工联调见[统一清单](manual-acceptance.md) A5、G0。

## 近期已完成功能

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
git rev-list --left-right --count origin/feature/reading-tasks...HEAD
git log --oneline origin/feature/reading-tasks..HEAD
git log -8 --oneline --decorate
git diff --stat
git diff --cached --stat
```

### 2026-12-21 分支快照（历史记录，以下提交均已推送）

写本文前，`origin/feature/reading-tasks` 指向 `004cb1d`（PR #13），本地 `feature/reading-tasks` 指向 `88227e0`。`rev-list` 当时输出 `0 6`，左列为仅远端跟踪分支有的提交数，右列为仅本地有的提交数。以上命令读取本地记录。后续若要推送，先用 `git fetch origin` 更新跟踪分支，再重新核对差异。

| 本地提交（由早到晚） | 内容 |
| --- | --- |
| `fcf7ebd` | 单卡复习记录，翻面后查看最近五次评分 |
| `4c571ba` | 个人学习统计方案与复习记录交接 |
| `264b754` | 个人学习统计、近七天趋势和评分分布 |
| `3f58a1a` | 原词与原形分组、选义建卡和首次进度保留 |
| `820ee23` | 普通注册可选教师，邀请注册限定学生 |
| `88227e0` | 毕设需求核对与班级成员管理计划 |

- 继续开发沿用集成分支。保留 `main`、`feat/auth`、`feat/class-management`、`plan` 和独立演示分支 `feature/compose-demo`。旧班级分支的 `7c8e489` 与集成分支已有补丁等价，内容为建班和邀请。
- 写本文前仅有用户对 `.gitignore` 添加 `tmp/` 的未暂存改动。保留该改动，按文件暂存本轮工作，避开 `.gitignore`、本机 `.env`、临时截图、词库和毕业设计材料。

### 历史功能分支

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

1. **核对验收环境。** 取卡统一使用无请求体的 `POST /v1/study:draw`。即使没有模型也需要 `generated_examples` 表。指定的验收库缺表时先执行 [003_generated_examples.sql](../../docker/pg/init-scripts/003_generated_examples.sql)。此前已确认本机 Compose 库有此表，切换数据库后再核对。演示词条已存在时不要重复导入。
2. **联调真实模型。** [配置示例](../../server/.env.example)中的 `OPENAI_MODEL`、`OPENAI_BASE_URL`、`OPENAI_API_KEY` 缺一项就不调用模型。默认开启 `EXAMPLES_REVIEW`。按[接手步骤](#新会话从哪里开始)记录首批结果及复核情况。
3. **集中验收与复测。** 按[开题报告重点用例](requirements-review.md#联调与论文材料)留证。未接模型也能先验收基础操作。需要继续复测时保留临时班级，最后才执行退班和删班。
4. **词库后置。** [完整词典导入器](../../server/scripts/import_dictionary.py)已完成。离线校验含 67,984 个词条、73,208 个词性、99,244 个释义和 129,186 条例句。用户恢复此项后按[导入指南](dictionary-import.md)先在独立空库试导入并核对 RN 样例，正式导入另行安排。独立「我的词库」页和其他报告外扩展不在本轮范围。

### 待联调验收

由用户按[统一清单](manual-acceptance.md)集中验收，现有 47 项。重点检查教师注册与建班、邀请注册、昵称修改、班级名单、移除与重入、任务学情汇总与筛选、阅读计时和计数、原词与原形、单卡连续学习、个人学习统计、按义项查看复习记录、真实问答、生成例句的义项与难度、轮换和个人重新生成。退班与删班放在最后，只删除本轮临时班级。接口与异常边界见[补充检查](acceptance.md)。

本地「阅读测试班」使用 [teacher01 / student01](../../docker/pg/init-scripts/example.sql)，初始密码均为 `12345678`（已有库不会自动更新密码，原密码不足 8 位时请注册新账号验收）。[bank 和 river 演示词条](../../docker/pg/demo/reading.sql)仅供空词典测试库使用，已有词典时不要重复导入或覆盖。验收新计数时优先从邀请注册新学生，避免旧卡影响结果。

## 验证记录

**2026-12-24 后端全量回归。** 认证 38 项、班级 46 项、阅读任务 44 项、学习 60 项、词典导入器 19 项，共 207 项通过，失败、错误和跳过均为 0，保留 153 条警告。使用隔离容器及测试数据，未导入真实词库。单独运行的[师生主流程联调](#师生主流程联调)不计入这 207 项。

复跑时从仓库根目录执行，JUnit 报告保留在本机。

```powershell
Push-Location server
.\.venv\Scripts\python.exe -m pytest -o addopts= -q --tb=short --junitxml=../tmp/reading-flow/backend-regression.xml tests
Pop-Location
```

**2026-12-22 历史回归记录**

- 后端认证、班级、阅读、学习与词典测试合计 205 项通过。集成测试使用 Docker Testcontainers 的 PostgreSQL 和 Redis，模型请求用模拟响应。已覆盖师生改名与账号隔离、名单及历史统计中的昵称更新、建班权限、双词条查词计数、跨文章建卡与评分保留、个人统计、标题搜索、在班汇总与跨页筛选、北京时间边界以及教师移除、退班和删班后的历史保留。
- 前端构建与相关 Oxlint 通过，保留已有大包警告。Chromium 使用模拟接口，先测 1440px 再测 390px 和 320px。串行回归 51 个场景全部通过（含 4 个父测试共 55 项），覆盖师生个人资料、改名校验、取消和失败重试、教师注册与建班、班级名单、任务搜索与原页返回、任务统计筛选、邀请注册、双词条跳转、原句问答、选义建卡和学习统计刷新。提交 `5a897b9` 固定班级确认按钮的无障碍名称，布局检查等弹窗动画结束后再测量。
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
