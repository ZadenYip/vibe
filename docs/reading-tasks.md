# 阅读任务模块

更新于 2026-12-26

第一次亲自操作请打开[用户验收指南](reading-tasks/user-acceptance.md)，按师生顺序走一遍。集中验收用[完整 47 项清单](reading-tasks/manual-acceptance.md)记录结果。开发进度和测试证据见[阅读任务交接](reading-tasks/handoff.md#本轮交接)。

老师在班级发布阅读任务，学生打开任务查看要求，点击「开始阅读」后加载正文并计时。学生可以选词查词典，按释义加入学习，在个人学习页翻卡并评分。[师生主流程联调](reading-tasks/handoff.md#师生主流程联调)已使用隔离库和模拟模型跑通。用户正在手工验收，完整词库后置。

<a name="51-下次从这里继续"></a>

## 下次从这里继续

**任务书八项基本功能均有实现。** 开题报告四个重点用例已有自动化验证记录。继续验收时先看[本轮交接](reading-tasks/handoff.md#下次验收从哪里继续)，优先复测翻面位置、词典排版和临时问答。

[个人资料与昵称](reading-tasks/handoff.md#个人资料与昵称)已实现。师生可以从顶部导航修改自己的昵称，登录 ID 和角色保持不变。

[任务标题搜索与返回](reading-tasks/handoff.md#任务标题搜索与返回)已实现。师生可按标题搜索已发布任务，返回列表时保留搜索词和页码。

**[班级成员管理](reading-tasks/handoff.md#班级成员管理)和[任务学情汇总](reading-tasks/api.md#任务列表与教师统计)已实现。** 所属教师可查看、搜索和移除在班学生，也可按任务筛选无记录的学生。班级信息编辑未列入必做范围，完整词典导入和「我的词库」后置，演示部署暂缓。

[原词与原形分组展示](reading-tasks/requirements-review.md#词形还原与候选义项)已实现。词典同时收录 `ran` 和 `run` 时，学生选中 `ran` 也能直接选择 `run` 的动词「经营」义。

[学生个人学习统计](reading-tasks/review.md#个人学习统计)已支持今日学习、近七天趋势、评分分布和累计学习。

学生班级详情已展示[本班累计新增释义数](reading-tasks/handoff.md#班级新增学习释义总数)。复习时翻面后可查看[当前义项的复习记录](reading-tasks/review.md#查看当前义项的复习记录)，同词不同义的进度分开显示。

本地分支已支持[师生注册与邀请入班](reading-tasks/api.md#师生注册与邀请入班)。普通注册可选择学生或教师，邀请入班仍限定学生。退班、删班、[原句问答](reading-tasks/api.md#原句问答)和[按义项生成简单例句](reading-tasks/review.md#按义项生成简单例句)已实现。本机已配置模型，继续验收实际回答和例句质量。详见[最新交接](reading-tasks/handoff.md#本轮交接)。

词典官方 ID 与 Epoch 毫秒时间采用 `BIGINT`，内部外键采用 `ON DELETE RESTRICT`，已确认。复习取卡返回独立的 `card.content`，前端用固定模板组织正反面。卡片字段去掉 Audio，可空文本固定返回 `null`，英美音标分别提供，公开标量 ID 使用 JSON 数字。[表设计](reading-tasks/data-model.md#postgresql-适配) · [复习卡片内容](reading-tasks/review.md#复习卡片内容)

复习概览保留 `totalCount`，`earlyCount` 统计东八区当日稍后到期的学习或重学卡。复习接口使用 PostgreSQL 读取队列和保存评分，耗时由客户端提交，评分日志仅追加。复习流程不使用 Redis、评分不做幂等或并发保护。新前端采用 React + TypeScript，本地使用 Vite 代理 API，Compose 演示由 Nginx 提供静态页面和同源 API 代理。[复习设计与交接](reading-tasks/review.md#待继续设计) · [前端运行规划](reading-tasks/handoff.md#前端运行与演示部署) · [接手指南](reading-tasks/handoff.md#后续顺序)

## 按主题阅读

| 子文档 | 内容 |
| --- | --- |
| [毕设需求核对](reading-tasks/requirements-review.md) | 任务书八项功能对照、真实词条样例、后续开发顺序和开题报告重点用例 |
| [任务与阅读流程](reading-tasks/workflow.md) | 草稿、发布和修改，查词、加入学习、统计展示、权限与历史保留 |
| [阅读计时](reading-tasks/timing.md) | 进入、心跳、窗口接管、Redis 状态、时长入库和错误处理 |
| [表设计](reading-tasks/data-model.md) | 任务、文章、统计与学习卡片的字段、索引和事务 |
| [接口约定](reading-tasks/api.md) | 草稿、发布、查询、查词、加入学习、统计和复习的接口契约 |
| [代码结构](reading-tasks/code-structure.md) | 阅读任务首期服务端、前端、数据库与测试代码的目录规划 |
| [个人学习与复习](reading-tasks/review.md) | 个人学习概览、词典例句、FSRS 队列、评分和复习验收 |
| [手工验收清单](reading-tasks/manual-acceptance.md) | 从建班到复习的操作步骤、预期结果、模型质量抽查和问题记录 |
| [接口与边界检查](reading-tasks/acceptance.md) | 自动保存、并发、权限、计时、统计和复习的补充验证 |
| [完整词典导入](reading-tasks/dictionary-import.md) | 文件离线检查、独立数据库试运行和导入核验 |

## 当前实现状态

- `000_schema.sql` 定义阅读任务和统计表，`001_learning.sql` 定义词典四表和学习卡片表，`002_review.sql` 定义复习日志表，`003_generated_examples.sql` 定义简单例句表。已用隔离 PostgreSQL 验证初始化。更换验收库时按[环境准备](reading-tasks/manual-acceptance.md#开始前)检查例句表。
- [阅读计时](reading-tasks/timing.md)支持前台心跳、窗口接管和状态过期。[查词与建卡](reading-tasks/api.md#查词与建卡实现)一次匹配原词和原形，首次建卡记录来源并递增任务统计。重复查词会显示本人的已加入状态。
- `web` 使用 Vite、React、TypeScript 和 Ant Design，React Router 按页面加载，API 请求使用 Axios。Vite 本地代理已配置，Compose 演示配置在 [PR #7](https://github.com/ZadenYip/vibe/pull/7) 中待运行验收。
- 完整词典文件已通过离线校验。导入时先在独立空库执行数据库 dry-run，确认通过后再导入 PostgreSQL。不要覆盖现有演示库。
