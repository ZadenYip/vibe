# 阅读模块接口约定

[返回阅读任务模块总览](../reading-tasks.md)

## 风格与当前边界

- 遵循 **Google AIP 风格**，保持简单，逐项确认需求。
- 沿用登录 Cookie 和服务端会话身份，不由客户端指定操作者；现有班级 API 仅供参考，本轮不重构。
- 资源名 `name` 使用路径字符串，例如 `classes/10000/readingTasks/20000`。其他公开标量 ID 在 JSON 中使用数字，数据库 ID 使用 `BIGINT`。导入和响应前核对词典 ID 处于前端安全整数范围内。
- 参考：[资源名 AIP-122](https://google.aip.dev/122)、[创建 AIP-133](https://google.aip.dev/133)、[更新 AIP-134](https://google.aip.dev/134)、[自定义方法 AIP-136](https://google.aip.dev/136)、[请求去重 AIP-155](https://google.aip.dev/155)、[部分响应 AIP-157](https://google.aip.dev/157)、[分页 AIP-158](https://google.aip.dev/158)。

<a name="学生注册与邀请入班"></a>

## 师生注册与邀请入班

| 入口 | 可注册的身份 | 成功后 |
| --- | --- | --- |
| 普通登录页「注册账号」 | 默认学生，可用方向键或点击选择教师 | 进入「我的班级」。教师可创建班级，学生可加入班级 |
| 从 `/join-class` 或带 `invite_code` 的邀请链接进入「注册学生账号」 | 仅学生，不显示身份选择 | 返回加入班级页，保留已有邀请码，等待学生确认 |

1. 通过 `POST /v1/auth/register` 提交 `log_id`、`password`、`role`。学生传 `1`，教师传 `2`。登录 ID 为 3–16 个字符，作为初始昵称。登录和注册密码均为 8–16 个字符，前端比对两次输入。邀请码、入班暗号及确认密码均不随注册提交。
2. 注册成功返回 `200`、`id` 和登录会话 Cookie。页面调用 `GET /v1/auth/me`，核对账号 ID 与所选角色。若会话无法确认，保留 ID、清空密码，提示使用新账号登录，不自动重复注册。`409 LOGIN_ID_ALREADY_EXISTS` 时可保留身份修改 ID。返回登录后再进入普通注册，默认选择学生。
3. 回到邀请页时预填邀请码，暗号留空。仅在主动点击「确认加入」后请求 `POST /v1/classes:join`。邀请已失效时可替换新码，已创建的学生账号仍然可用。

## 登录状态与退出

师生共用登录 Cookie 和 Redis 会话，通过以下接口恢复页面状态及退出。

| 操作 | 方法与路径 | 成功响应 | 其他响应 |
| --- | --- | --- | --- |
| 查询当前用户 | `GET /v1/auth/me` | `200`，返回 `{"id":10000,"role":2}` | 未登录或会话失效为 `401 UNAUTHENTICATED`，Redis 暂时不可用为 `503 SERVICE_UNAVAILABLE` |
| 退出登录 | `POST /v1/auth/logout` | `204 No Content`，撤销当前 Redis 会话并清除登录 Cookie | Redis 暂时不可用为 `503 SERVICE_UNAVAILABLE` |

`id` 为当前用户数字 ID，`role` 使用现有角色枚举值，学生为 `1`、教师为 `2`。退出时没有有效会话也返回 `204` 并清除 Cookie。登录后前端调用 `/auth/me` 获取角色；页面刷新时也调用该接口恢复会话状态。

首期登录、会话、班级与阅读任务接口所依赖的 PostgreSQL 或 Redis 临时不可用时，返回 `503 SERVICE_UNAVAILABLE`，使用 `detail.code` 和 `detail.message` 错误结构。

## 个人资料与昵称

师生从顶部「个人资料」打开弹窗时调用 `GET /v1/auth/profile`。保存时调用 `PATCH /v1/auth/profile`，请求体仅包含 `{"nickname":"小明"}`。两者均从会话确定本人，成功返回 200 和最新资料，并设置 `Cache-Control: no-store`。

```json
{"id":10000,"login_id":"student01","role":1,"nickname":"小明"}
```

- 昵称去掉首尾空白后为 1–16 个 Unicode 码点，不能包含控制字符、行分隔符或段分隔符。允许重名。空值、超长、缺少昵称或额外提交账号 ID、角色等字段返回 422。
- 未登录或会话失效返回 401。加载失败可重试，保存失败保留输入。取消不发修改请求。登录 ID、角色、密码和学习记录保持不变。
- 重新查询班级名单或任务统计时显示当前昵称，历史统计仍按学生 ID 关联。教师可在成员名单用登录 ID 区分同名学生。

## 草稿接口

三个接口都使用登录老师的身份，班级须有效且归该老师所有。

| 操作 | 方法与路径 | 请求体 | 成功响应 |
| --- | --- | --- | --- |
| 获取或创建草稿 | `POST /v1/classes/{class_id}/readingTasks:getOrCreateDraft` | 无 | 新建和恢复均返回 `200` 和完整草稿。恢复已有草稿时保留原内容和更新时间 |
| 整份保存 | `POST /v1/classes/{class_id}/readingTasks/{task_id}:saveDraft` | `title`、`requirements`、`content` 三个字段必传，清空阅读要求传 `null` | `200`，返回刚保存的整份草稿及更新时间 |
| 发布 | `POST /v1/classes/{class_id}/readingTasks/{task_id}:publish` | 无 | 首次和重复发布均返回 `200` 和完整的已发布任务，保留原任务、文章 ID 及首次发布人和时间 |

获取或创建草稿、整份保存、发布以及修改已发布任务（`PATCH`）成功时，均返回 `200` 和以下八个字段。前端从 `name` 取得固定任务 ID，保存和发布始终使用这个 ID。发布读取最后一次成功保存的内容。

| JSON 字段 | 数据来源 | 取值约定 |
| --- | --- | --- |
| `name` | `reading_tasks.class_id`、`reading_tasks.id` | 资源名字符串，例如 `classes/10000/readingTasks/20000` |
| `status` | `reading_tasks.status` | 新建为 `draft`，首次发布后为 `published` |
| `title` | `reading_tasks.title` | 字符串，新草稿为 `""` |
| `requirements` | `reading_tasks.requirements` | 新草稿为 `null`。保存时传 `null`、空串或纯空白均存为并返回 `null`。有实际文字时保留原文和换行 |
| `content` | 按 `reading_tasks.article_id = articles.id` 读取 `articles.content` | 正文字符串，新草稿为 `""` |
| `createTime` | `reading_tasks.created_at` | 创建草稿的时间 |
| `updateTime` | `reading_tasks.updated_at` | 恢复草稿沿用原值。整份保存成功后返回本次保存时间，修改已发布内容后返回本次修改时间。单纯发布沿用上次内容保存时间 |
| `publishTime` | `reading_tasks.published_at` | 草稿为 `null`。首次发布时写入，重复发布返回任务当前内容和首次发布时间 |

三个时间字段有值时均为带三位毫秒的 UTC RFC 3339 字符串，例如 `2026-12-03T02:15:30.125Z`。列表和详情的 `publishTime` 使用同一格式。

| 情形 | 已确认的响应及处理 |
| --- | --- |
| 未登录、非教师、班级不可访问（不存在、已删除或属于其他老师） | 分别返回 `401`、`403`、`404` |
| 保存时缺字段、类型错误或字数超限 | `422`，指出错误字段；三个字段均保留上次保存的值 |
| 已发布任务收到草稿保存请求 | `409 READING_TASK_ALREADY_PUBLISHED`，页面提示「任务已发布，无法保存草稿」并保留当前输入 |
| 发布时标题或正文为空白 | `400 READING_TASK_INCOMPLETE`，指出需补齐的字段，任务仍为草稿 |

未登录返回 `401 UNAUTHENTICATED`，非教师返回 `403 FORBIDDEN`。先检查班级归属，班级不可访问返回 `404 CLASS_NOT_FOUND`。班级可访问时，保存或发布的任务不存在或不属于该班，返回 `404 READING_TASK_NOT_FOUND`。老师保存草稿时的不可访问提示和输入保留行为见[权限与历史保留](workflow.md#权限与历史保留)。

## 计时、统计与任务查询接口

| 操作 | 路径 | 状态 |
| --- | --- | --- |
| 进入阅读 | `POST /v1/classes/{class_id}/readingTasks/{task_id}:enter` | 已确认 |
| 阅读心跳 | `POST /v1/classes/{class_id}/readingTasks/{task_id}:heartbeat` | 已确认 |
| 查词 | `POST /v1/classes/{class_id}/readingTasks/{task_id}:lookupWord` | `200`，原词与原形均命中时在词条对象中附加 `lemmaEntry`，均未命中返回 JSON `null` |
| [原句问答](#原句问答) | `POST /v1/classes/{class_id}/readingTasks/{task_id}:askSentence` | 返回 `200` 和 `{"answer":"..."}` |
| 加入学习 | `POST /v1/classes/{class_id}/readingTasks/{task_id}:addToLearning` | 已确认，请求体只传 `defId`，首次和重复加入均返回 `204 No Content` |
| 教师查看任务统计 | `GET /v1/classes/{class_id}/readingTasks/{task_id}/studentStats?page=1` | 首期交付接口和教师页面 |
| 班级阅读任务列表 | `GET /v1/classes/{class_id}/readingTasks?page=1` | 师生共用。仅学生响应包含顶层 `myClassNewSenseCount` 和每条任务的 `myStats`。 |
| 师生查看已发布任务详情 | `GET /v1/classes/{class_id}/readingTasks/{task_id}` | 学生阅读页与教师编辑页取正文时均传 `view=FULL` |
| 老师修改已发布任务 | `PATCH /v1/classes/{class_id}/readingTasks/{task_id}` | 部分更新请求、成功响应和字段校验错误已确认 |

进入与心跳使用相同的 JSON 请求体：

```json
{
  "windowId": "550e8400-e29b-41d4-a716-446655440000"
}
```

- `windowId` 为必填 UUID 字符串，由页面实例生成并保存在内存中。班级和任务由路径指定，学生身份取登录会话。
- 「实际进入阅读」与只读详情分开；前端收到进入成功后，再开始正常心跳周期。状态处理、计时、成功响应和错误响应见[阅读计时](timing.md)。
- 学生点击「查词典」时，请求体只传选中的拼写，例如 `{"word":"running"}`。响应类型为 `DictionaryLookup | null`。顶层保留实际命中的 `word`、音标 `phoneticSymbol` 和按词性分组的 `senses`，每条释义带 `defId` 和布尔值 `inLearning`。原词与不同的原形都命中时再附加完整的原形词条，见[查词与建卡实现](#查词与建卡实现)。原词和原形都按当前登录学生与释义 ID 判断是否已有卡片，跨文章和班级共享该状态。
- 学生点击某条释义的「加入学习」时，路径指定当前任务，请求体只传该条的 `defId`，例如 `{"defId": 5}`。后端从登录会话取得学生身份，从任务取得来源文章。首次加入时保存来源任务和文章；已有卡片时保留首次来源和计数。首次加入和重复加入均返回 `204 No Content`，响应体为空。前端收到 `204` 后仅将所点释义显示为「已加入」，其他释义保持原样。

### 任务详情

省略 `view` 时，`200` 响应包含 `name`、`title`、`publishTime` 和 `requirements`。传 `view=FULL` 时仅增加 `content`。其他 `view` 值返回 `422`。

所属老师用 `view=FULL` 打开已发布任务的编辑页，再用 `PATCH` 保存改动。学生点击「开始阅读」后，前端等待 `:enter` 返回 `204` 才请求 `view=FULL`。每次详情 GET 都检查当前班级访问权和任务发布状态。正文读取独立于 Redis 阅读计时状态，无需传 `windowId`。

### 任务列表与教师统计

- 师生可用 `GET /v1/classes/{class_id}/readingTasks?page=1&q=river` 搜索本班已发布任务。可选的 `q` 最长 50 个字符，超过返回 422。去掉首尾空白后按标题做不区分大小写的子串匹配，百分号和下划线按字面匹配。省略或全为空白时返回全部。先筛选再排序和分页，`totalPages` 按匹配条数计算。搜索不影响学生的班级累计数。
- 班级列表返回 `readingTasks`、`page` 和 `totalPages`。仅列出本班已发布任务，按发布时间降序，同一时间按任务 ID 降序。每项包含 `name`、`title`、`publishTime`。仅学生响应另含本人的 `myStats`，其中 `readingDurationSeconds`、`lookupCount`、`newSenseCount` 均为非负整数，无记录时三项均为 `0`。
- 学生任务列表顶层的 `myClassNewSenseCount` 是本人首次从本班任务加入学习的义项总数。按学习卡的 `source_task_id` 关联来源任务统计，跨任务、跨班重复加入只归首次来源，同词不同义分别计数。无记录返回 `0`，翻页或请求超出范围的页码时总数不变。退班后无法访问，重入后保留原累计数。教师响应省略此字段。
- 教师统计返回 `summary`、`studentStats`、`page` 和 `totalPages`。每行包含数字 `studentId`（行标识）、昵称 `nickname`、布尔值 `hasLeftClass`，以及上述三项统计字段。默认先列全部在班成员，无记录者补零，再列有该任务统计记录的退班学生，两组各按学生 ID 升序。列表、详情和统计查询均为只读。
- `group` 默认为 `all`。传 `recorded` 或 `unrecorded` 分别查询有、无本任务统计记录的在班学生，传 `left` 只查有历史记录的退班学生。其他值返回 422。先筛选再分页，`totalPages` 随筛选变化。
- `summary` 独立于筛选和分页。`memberCount` 是在班人数，`recordedCount` 是有记录的在班人数，`leftCount` 是有历史记录的退班人数。仅进入页面未产生统计时计为无记录，只查词或建卡时即使阅读时长为零也算有记录。三项累计值仅汇总在班学生，同一释义由不同学生首次加入时分别计数。

两种列表均固定每页 10 条。省略 `page` 取 `1`，只接受正整数字面值。零、负数、小数（包括 `1.0`）或非数字均返回 `422`。成功响应的 `page` 是请求页码，`totalPages` 是总条数除以 10 后向上取整。分页栏只显示页码，总页数为零时隐藏。

| 分页情形 | HTTP | 响应示例 |
| --- | --- | --- |
| 班级尚无已发布任务，省略页码 | `200` | `{"readingTasks":[],"page":1,"totalPages":0}` |
| 在班 11 人且均无记录，请求第 3 页 | `200` | `{"studentStats":[],"page":3,"totalPages":2,"summary":{"memberCount":11,"recordedCount":0,"leftCount":0,"readingDurationSeconds":0,"lookupCount":0,"newSenseCount":0}}` |

### 查询与管理权限

未登录返回 `401 UNAUTHENTICATED`。学生调用教师草稿、发布、修改或统计接口返回 `403 FORBIDDEN`。业务错误使用 `detail.code` 与 `detail.message`，参数校验失败使用 `422` 和字段错误 `detail` 数组。

| 请求 | 返回 `404` 的条件与错误码 |
| --- | --- |
| 师生查班级任务列表 | 班级不存在、已删除或当前用户无权访问，返回 `CLASS_NOT_FOUND` |
| 老师查已发布详情、统计或管理任务 | 先查班级，班级不存在、已删除或属于其他老师时返回 `CLASS_NOT_FOUND`。在自己有效的班级中，任务不存在或属于其他班级时返回 `READING_TASK_NOT_FOUND`。通过已发布详情、统计或 `PATCH` 接口请求草稿也返回 `READING_TASK_NOT_FOUND` |
| 学生查默认详情或正文 | 班级不存在或已删除、学生非当前成员、任务不存在、跨班或仍为草稿，统一返回 `READING_TASK_NOT_FOUND` |

### 查词与建卡实现

两个操作均要求学生登录。服务端按路径检查有效班级、成员身份和已发布任务。以下示例使用虚构词条，路径前缀为 `/v1/classes/{class_id}/readingTasks/{task_id}`。

服务端使用 `simplemma` 取得英文原形，去掉重复拼写，在一次词典查询中精确匹配。原词和原形相同或仅命中一方时，仍返回单个词条，不输出 `lemmaEntry`。均未命中返回 `null`。原词与不同的原形均命中时，原词始终放在顶层，原形放在 `lemmaEntry`。例如提交 `{"word":"ran"}` 后，双命中响应如下。

```json
{
  "word": "ran",
  "phoneticSymbol": {"bre": "ræn", "ame": "ræn"},
  "senses": [
    {
      "partOfSpeech": "",
      "definitions": [{"defId": 3, "inLearning": false, "definition": {"src": "past of run", "target": "run 的过去式"}, "examples": []}]
    }
  ],
  "lemmaEntry": {
    "word": "run",
    "phoneticSymbol": {"bre": "rʌn", "ame": "rʌn"},
    "senses": [{
      "partOfSpeech": "verb",
      "definitions": [
        {"defId": 4, "inLearning": true, "definition": {"src": "move quickly on foot", "target": "跑"}, "examples": []},
        {"defId": 5, "inLearning": false, "definition": {"src": "manage a business", "target": "经营"}, "examples": []}
      ]
    }]
  }
}
```

查词结果的 `bre` 取英音，`ame` 取美音，缺失文本返回空字符串。例句与释义均使用 `src` 和 `target`。词性、释义和例句按各自 ID 升序排列。每次请求最多计一次，明确未命中返回 JSON `null` 并计一次，词典故障不计数。

学生选择上例的「经营」时向 `:addToLearning` 提交 `{"defId":5}`。服务端从词典取得目标词 `run`，从任务取得文章。首次插入卡片时同步递增该任务的 `new_sense_count`。重复加入保留首次来源，首次和重复均返回空响应 `204`。查词时 `inLearning` 为 `true` 的释义直接显示禁用的「已加入」。加入成功后立即更新所点释义，响应丢失时可以重新查词确认或重试。

| HTTP | 处理 |
| --- | --- |
| 404 `READING_TASK_NOT_FOUND` | 任务不存在或不可访问，返回首页 |
| 404 `DEFINITION_NOT_FOUND` | 指定释义不存在，提示重新查词 |
| 422 | 检查请求字段。单词限 128 字符，允许英文字母及单词内部的连字符或撇号。释义 ID 为正整数 |
| 503 `DICTIONARY_UNAVAILABLE` | 查询或写入暂时不可用，可重试 |

### 原句问答

仅当前班级的学生可对已发布任务提问。选中短语或句子可直接打开问答，选中单词可从词典浮窗进入。快捷提问只填入草稿。点击发送箭头或按 Enter 发送，Shift + Enter 换行，Ctrl/Cmd + Enter 也可发送。弹窗内支持连续追问，关闭即清空。应用不把对话写入数据库或浏览器存储，问答不增加查词次数，也不创建学习卡。

例如，正文为 `I left the bank at five. Then I sat on the bank of the river.`，学生选中第二个 `bank` 后向 `:askSentence` 提交以下请求。

```json
{
  "start": 25,
  "sentence": "Then I sat on the bank of the river.",
  "selection": "bank",
  "question": "这里的 bank 为什么是河岸？"
}
```

首问提交以上四个必填字段，追问可附加 `history`，禁止额外字段。字符串去除首尾空白后不能为空，位置和长度均按 Unicode 码点计算。

| 字段 | 约定 |
| --- | --- |
| `start` | `sentence` 在任务正文中的起点，从 0 开始，整数范围为 0 至 4999 |
| `sentence` | 最多 600 字，须与正文从 `start` 开始的片段完全一致。选区跨句或所在句超过 600 字时，客户端使用选区本身 |
| `selection` | 所选文字，最多 600 字，须包含在 `sentence` 中 |
| `question` | 学生的问题，最多 300 字 |
| `history` | 可选，按从旧到新的顺序提交当前弹窗最近 10 轮成功问答。每轮仅含 `question` 和 `answer`，分别最多 300 字和 1500 字 |

服务端核对正文后，从数据库中的正文截取原句前后各最多 120 字，连同原句、所选文字、问题和本次提交的问答记录交给模型。历史内容只作为理解追问的材料，客户端不能指定消息角色。调用前释放数据库连接，模型等待上限为 25 秒，不自动重试。成功返回 `200`，例如 `{"answer":"这里的 bank 指河岸，of the river 说明它与河流有关。"}`。回答支持 Markdown 加粗、列表、引用和代码等排版。页面不执行原始 HTML，不加载回答中的外部图片或启用外链。发送失败保留已完成的问答并恢复草稿，关闭后忽略迟到的响应。

服务端需配置 [server/.env.example](../../server/.env.example) 中的 `OPENAI_MODEL`、`OPENAI_BASE_URL` 和 `OPENAI_API_KEY`。任一项为空时不调用模型，查词和加入学习仍可使用。

原句问答、例句生成和例句复核共用模型。以 GPT-6.2 Sol 中度推理为例，在 `server/.env` 设置 `OPENAI_MODEL=gpt-6.2-sol` 和 `OPENAI_REASONING_EFFORT=medium`，修改后重启后端。推理强度留空时不传该参数，输出上限为 768 个 token。指定推理强度后，推理和答案共用 4096 个 token 的上限。

| HTTP | 处理 |
| --- | --- |
| 401 / 403 | 未登录或当前用户不是学生 |
| 404 `READING_TASK_NOT_FOUND` | 任务未发布、不存在或不可访问，阅读页提示后返回首页 |
| 409 `READING_TEXT_CHANGED` | 原句位置或选区不匹配，刷新正文后重新选择 |
| 422 | 字段缺失、多余、类型错误、空白或超出范围 |
| 429 `READING_QA_LIMIT` | 每名学生跨任务共用 60 秒固定窗口，最多 10 次。通过正文校验后开始计数，模型调用失败也占用次数 |
| 503 `READING_QA_UNAVAILABLE` | 配置不全、模型调用失败、超时或回答为空。页面保留问题，学生可稍后手动重试 |

## 个人学习与复习接口

以下接口使用当前登录学生身份和 PostgreSQL。复习队列、计分和日志不使用 Redis。登录仍沿用现有 Redis 会话。公开标量 ID 均为 JSON 数字，资源名 `name` 继续使用路径字符串。

| 操作 | 方法与路径 | 请求体 | 成功响应 |
| --- | --- | --- | --- |
| 查询个人学习概览 | `GET /v1/study/overview` | 无 | `200`，返回 `totalCount`、`dueCount`、`newCount`、`earlyCount` |
| 查询个人学习统计 | `GET /v1/study/statistics` | 无 | `200`，返回[最近七天和历史汇总](#个人学习统计) |
| 取下一张卡 | `POST /v1/study:draw` | 无请求体 | `200`，返回 `card`，无可取卡时 `card` 为 `null` |
| 查看当前义项的复习记录 | `GET /v1/study/cards/{card_id}/reviewHistory` | 无 | `200`，返回学习阶段、累计评分次数、当前到期时间和最近五次评分 |
| 生成简单例句 | `POST /v1/study:generateExamples` | `cardId`、可选的 `regenerate` | `200`，返回 `generatedExamples`，不改变评分或队列 |
| 提交评分 | `POST /v1/study:review` | `cardId`、`rating`、`durationMs` | 每个合法评分请求返回 `204 No Content` |

复习取卡返回独立的 `card.content`，由前端固定模板组织正反面。卡片字段采用 `word`、英美音标、词性、释义和例句。可空文本固定出现并以 `null` 表达。公开标量 ID 使用 JSON 数字。

```json
{
  "card": {
    "cardId": 20001,
    "senseId": 1,
    "content": {
      "word": "RN",
      "phonetic": {
        "bre": null,
        "ame": null
      },
      "partOfSpeech": "noun",
      "sourceDefinition": "a registered nurse ; also used after the name of a registered nurse",
      "targetDefinition": "注册护士（可用于姓名后）",
      "canGenerate": false,
      "generatedExamples": [],
      "contexts": [
        {
          "text": "An RN makes about $30 an hour in this city.",
          "translation": "在这座城市里一名注册护士的时薪约为30美元。"
        },
        {
          "text": "Alice Brody, RN",
          "translation": "注册护士爱丽丝·布罗第"
        }
      ]
    }
  }
}
```

卡片内容参考用户提供的 EnLangMemo 字段映射与预置模板。模板正面展示 `Word`、`Phonetic`、`Context`，背面再展示 `Source Definition`、`Target Definition`。本项目结合词性和多例句设计，卡片字段去掉 Audio。[字段映射](https://github.com/ZadenYip/EnLangMemo/blob/main/client/app/db/services/repetition/dic-note-mapping/dic-nt-mapping-types.ts) · [预置模板](https://github.com/ZadenYip/EnLangMemo/blob/main/client/app/db/services/repetition/note-template/nt-tpl-service-helper.ts#L16)

| 响应字段 | 数据来源与取值 |
| --- | --- |
| `card.cardId` | `learning_cards.id`，JSON 数字 |
| `card.senseId` | `learning_cards.sense_id`，关联 `definitions.def_id`，JSON 数字 |
| `card.content.word` | 建卡时从 `words.spelling` 保存的 `learning_cards.target_word` |
| `card.content.phonetic.bre`、`ame` | 关联词条的 `phonetic_bre`、`phonetic_ame`，任一字段缺失时返回 `null` |
| `card.content.partOfSpeech` | 所选释义经 `word_pos_id` 关联的 `word_poses.part_of_speech`，缺失时返回 `null` |
| `card.content.sourceDefinition`、`targetDefinition` | 所选释义的 `definitions.def_src`、`def_tgt` |
| `card.content.contexts[].text`、`translation` | 通过所选释义 ID 读取的 `examples.ex_src`、`ex_tgt`，按 `exp_id` 升序组装。译文缺失时为 `null` |
| `card.content.generatedExamples` | 三条简单例句，按当前卡片已评分次数轮换顺序。无结果时为 `[]`，词典例句仍在 `contexts` 中 |
| `card.content.canGenerate` | 服务端模型已配置且有释义文本时为 `true`。已保存的例句在停用模型后仍可读取 |

可空的音标、词性、释义和例句译文字段固定出现，缺失时返回 `null`。零条例句时返回 `contexts: []`。查词与加入学习使用数字 `defId`，复习卡片的数字 `senseId` 指向同一释义。无可取卡时返回 `{"card":null}`。

### 个人学习统计

`GET /v1/study/statistics` 只读，使用登录学生身份，无需指定学生或班级。未登录返回 `401`，非学生返回 `403`。响应使用 `Cache-Control: no-store`。

| 字段 | 口径 |
| --- | --- |
| `recentDays` | 固定七项，按北京时间日期升序排列，最后一项为今天。无活动的日期也返回，数值补零 |
| `recentDays[].date` | `YYYY-MM-DD`，从当日零点（含）到次日零点（不含） |
| `recentDays[].newSenseCount` | 当日首次加入学习的义项数，按本人卡片的 `created_at` 计数 |
| `recentDays[].reviewCount`、`recentDays[].durationMs` | 当日成功评分的次数与耗时毫秒和，按 `review_time` 归日 |
| `studyDays` | 历史上首次建卡或成功评分的自然日去重计数 |
| `reviewCount`、`durationMs` | 历史成功评分的总次数与耗时毫秒和 |
| `ratingCounts` | 四个整数，按评分 1 至 4 顺序对应忘记了、困难、记住了、很轻松。总和等于 `reviewCount`，无评分时为 `[0, 0, 0, 0]` |

同一次查询按一个北京时间确定今天，以同一个数据库快照读取本人建卡事件和所有评分日志。累计范围包含七天窗口之前的记录，截止到明天零点前。退班与删班不影响个人历史。前端根据累计评分次数计算各档占比，分母为零时显示空状态。

### 查看复习记录

学生在答案面点击「复习记录」时，以取卡返回的 `cardId` 请求本人的卡片。只读查询使用同一个数据库快照，响应不缓存。

```json
{
  "state": 1,
  "reviewCount": 1,
  "dueTime": "2026-12-20T09:01:00Z",
  "recentReviews": [
    {"reviewTime": "2026-12-20T09:00:00Z", "rating": 1, "durationMs": 3100}
  ]
}
```

`state` 的 0、1、2、3 分别对应新卡、学习、复习、重学。`reviewCount` 取卡片的 `repetitions`，新卡返回 0、`dueTime: null` 和空数组。日志按评分时间倒序，时间相同按日志 ID 倒序，最多五条。评分 1–4 与提交评分时一致。未登录返回 401，非学生返回 403，卡片不存在、已停止或属于他人均返回 404 `LEARNING_CARD_NOT_FOUND`，卡片 ID 非法返回 422。

### 生成简单例句

首次 `:addToLearning` 创建卡片并提交事务后，若模型已配置，后台按所选义项生成一组三句。建卡仍返回 `204`，不等模型。重复加入不触发生成。取卡始终只读。

旧卡补生成或失败后重试时，向 `POST /v1/study:generateExamples` 发送 `{"cardId":20001}`。只接受本人可用卡片的正整数 ID，服务端从卡片读取义项。默认复用已有结果。翻面后点击「重新生成例句」发送 `{"cardId":20001,"regenerate":true}`，成功后仅为当前卡片替换结果。客户端不传词条、释义或提示词。示例响应如下。

```json
{
  "generatedExamples": [
    {"sentence":"My parents run a small hotel.","targetForm":"run","translation":"我父母经营一家小旅馆。","targetTranslation":"经营"},
    {"sentence":"She runs a shop near our school.","targetForm":"runs","translation":"她在我们学校附近开店。","targetTranslation":"开"},
    {"sentence":"He ran a farm with his brother.","targetForm":"ran","translation":"他曾和哥哥一起经营农场。","targetTranslation":"经营"}
  ]
}
```

`:draw` 和 `:generateExamples` 的每条例句都可包含 `targetTranslation`。它是 `translation` 中与英文 `targetForm` 对应、只出现一次的连续中文片段。旧例句或无法确定片段的例句可以省略此字段。原有例句无需迁移。

未登录、非学生、卡片不可用或参数无效分别返回 `401`、`403`、`404 LEARNING_CARD_NOT_FOUND`、`422`。同一共享义项或同一张个人卡片正在生成时返回 `409 EXAMPLES_PENDING`。Redis 限制每名学生每 60 秒最多发起 10 批生成，自动、手动共用额度，复用结果不计数，超限返回 `429 EXAMPLES_LIMIT`。模型不可用、超时或结果未通过校验返回 `503 EXAMPLES_UNAVAILABLE`。失败保留原例句，仍可评分。详见[生成与复核规则](review.md#按义项生成简单例句)。

### 评分

评分请求示例：

```json
{"cardId":20001,"rating":3,"durationMs":13500}
```

- 概览汇总当前学生所有个人卡片。`totalCount` 为全部卡片数，`dueCount` 包含已到期的学习、重学和复习卡，`newCount` 为从未复习的新卡，`earlyCount` 为东八区当天稍后到期的学习或重学卡。概览只读，不修改调度状态。
- 统一使用同一次服务端时间 `T` 和东八区当日次日零点 `D`。`dueCount` 为 `queue IN (1, 2)` 且 `due <= T`。`newCount` 为 `queue = 0`。`earlyCount` 为 `queue = 1` 且 `T < due < D`。到期卡按 `due`、`id` 升序，新卡按 `created_at`、`id` 升序，提前卡按 `due`、`id` 升序。
- 服务端依次选已到期卡、新卡、当天稍后到期的学习或重学卡。没有候选时返回 `{"card":null}`。
- 成功取卡响应包含数字 `cardId`、数字 `senseId` 和 `content`。例句按 `exp_id` 升序完整返回，前端默认显示前三条，其余例句通过「查看更多例句」展开。无例句时显示目标词和可用音标。
- React 前端在显示卡片时开始计时，提交评分时发送 `durationMs`。服务端使用当前评分时间更新 FSRS 状态，将客户端耗时存入 `review_logs.duration_ms`。
- `rating` 使用整数 `1` 至 `4`，依次对应 `Again`、`Hard`、`Good`、`Easy`。评分请求只接受 `cardId`、`rating`、`durationMs`，未知字段、缺字段、类型错误、非正整数 `cardId`、负耗时或范围外评分返回 `422` 和字段校验 `detail` 数组。
- 服务端按登录学生验证卡片归属。不存在或不属于当前学生的卡片返回 `404 LEARNING_CARD_NOT_FOUND`。成功评分在同一 PostgreSQL 事务内更新卡片调度并追加日志，响应 `204`。`review_logs.id` 在评分写入时由数据库生成，不作为 API 字段。
- 每个合法评分请求都是一次新的评分记录。客户端再次发送相同请求时，服务端仍按新评分处理并追加日志。接口不提供评分幂等键，不处理并发评分。
- 错误响应沿用项目格式 `{"detail":{"code":"...","message":"..."}}`。未登录返回 `401 UNAUTHENTICATED`，非学生角色返回 `403 FORBIDDEN`，卡片不可访问返回 `404 LEARNING_CARD_NOT_FOUND`，校验错误返回 `422`，PostgreSQL 或现有登录会话 Redis 临时故障返回 `503 SERVICE_UNAVAILABLE`。
- 复习流程不使用 Redis 保存队列、卡片或待评分状态。现有登录会话继续使用 Redis，阅读计时继续使用 [阅读计时](timing.md) 所约定的 Redis 状态。
- 复习日志字段见[表设计](data-model.md#review_logs)。FSRS Python 库版本在业务编码时核验并锁定。

## 修改已发布任务

老师用 `PATCH` 提交 `title`、`requirements` 和 `content` 中的任意改动，省略的字段保留原值。多个窗口分别修改不同字段时，各自的修改都保留。同一字段以最后一次成功保存的值为准。提交的阅读要求为 `null`、空串或纯空白时清空，学生看到「暂无额外要求」。标题和正文仍须满足发布时的非空和字数要求。

| PATCH 请求体 | 结果 |
| --- | --- |
| `{"title":"第二周阅读"}` | 更新标题，保留原阅读要求和正文 |
| `{"title":"第三周阅读","requirements":null}` | 更新标题并清空阅读要求，保留原正文 |
| `{}` | 通过权限和发布状态检查后，返回 `200` 和当前完整任务，保留原更新时间 |

- 保存成功返回 `200` 和更新后的完整任务。页面用响应刷新内容并显示「已保存」。提交字段并成功保存时，`updateTime` 记录本次修改。`publishTime` 保留首次发布时间，学生已有统计继续保留。
- 任一字段校验失败时，整次修改不写入。接口返回 `422`，沿用项目的字段校验错误格式，指出字段和原因。页面保留本次输入，在相应字段旁提示，供老师修改后重新保存。
