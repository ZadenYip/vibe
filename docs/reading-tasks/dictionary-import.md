# 完整词典导入操作指南

本文说明如何将项目根目录的 `tmp/dictionary.jsonl` 导入 PostgreSQL。导入命令由你在本机执行，Codex 不会自行启动数据库或写入开发数据库。

## 导入内容

文件来自 [EnLangMemo ETL notebook](https://github.com/ZadenYip/EnLangMemo/blob/main/pipeline-data/crawler_to_db_etl.ipynb)，当前约 72 MB，包含按类型排列的 JSON Lines 记录：

| type | JSON 字段 | PostgreSQL 表 |
| --- | --- | --- |
| 0 | 单词、音标 | `words` |
| 1 | 词性 | `word_poses` |
| 2 | 双语释义 | `definitions` |
| 3 | 双语例句 | `examples` |

导入器位于 `server/scripts/import_dictionary.py`。它流式读取文件，每批最多 1,000 行，在一个数据库事务内完成导入。任何一行或约束出错时，事务回滚。相同主键重复运行时会保留数据库中的现有记录。

## 先离线检查文件

在仓库根目录执行以下命令。即使设置了 `DATABASE_URL`，此模式也不会连接数据库。

```powershell
.\server\.venv\Scripts\python.exe server/scripts/import_dictionary.py --check-only
```

脚本检查分组顺序、必填字段、整数范围、各表主键、精确拼写唯一性和父子引用。ID 必须在 1 到 9007199254740991 之间，便于前端使用 JSON 数字。只保留当前组和上一组的 ID 索引。请同时核对下方各组数量，文件在完整行处截断时仍有可能通过结构检查。数据库已有数据的冲突需要另做 dry-run。

## 准备数据库

**使用新的、空的 PostgreSQL 数据库。** 不要直接导入已有的演示库或装有正式词典的数据库。演示库含人工添加的 `bank` 和 `river`，来源文件也包含这类单词。词典表的 spelling 有唯一约束，若 ID 不同而拼写相同，导入会失败并整笔回滚。

先启动你准备好的 PostgreSQL，然后为它执行项目数据库初始化脚本，顺序如下：

1. `docker/pg/init-scripts/000_schema.sql`
2. `docker/pg/init-scripts/001_learning.sql`
3. `docker/pg/init-scripts/002_review.sql`
4. `docker/pg/init-scripts/003_generated_examples.sql`

初始化脚本只会在空数据库初始化时自动执行。若你使用已经初始化的空库，请按你的数据库管理方式执行上述 SQL。**不要为了导词典清空现有数据库卷。**

## 运行 dry-run

在仓库根目录打开 Git Bash。若 PostgreSQL 是由本项目 Docker Compose 暴露到本机的，主机填 `127.0.0.1`、端口填 `5432`。将数据库名、用户名和密码替换成 `docker/.env` 中对应的值。不要把下面的占位词原样提交给脚本。密码中的特殊字符需进行 URL 编码：

```bash
cd server
export DATABASE_URL='postgresql://实际用户名:实际密码@127.0.0.1:5432/实际数据库名'
.venv/Scripts/python.exe scripts/import_dictionary.py ../tmp/dictionary.jsonl --dry-run
```

dry-run 会实际读取完整文件，并在 PostgreSQL 事务中检查写入和外键约束，最后回滚，不保留任何数据。成功时会输出各类型解析数量。当前文件应约为：

- type 0：67,984
- type 1：73,208
- type 2：99,244
- type 3：129,186

若数量不同，先查看文件是否被替换或截断。若出现主键、拼写唯一性或外键错误，dry-run 会报错并回滚。请先确认连的是空词典数据库，且初始化表脚本执行完整。

## 正式导入

dry-run 成功并确认连接地址无误后，使用相同的连接变量运行正式导入：

```bash
.venv/Scripts/python.exe scripts/import_dictionary.py ../tmp/dictionary.jsonl
```

成功时会输出 `imported` 和各类型记录数。数据库提交由脚本在读取和插入全文件成功后执行。

## 导入后核验

使用 psql 或数据库管理工具检查数量：

```sql
SELECT 'words' AS table_name, count(*) FROM words
UNION ALL SELECT 'word_poses', count(*) FROM word_poses
UNION ALL SELECT 'definitions', count(*) FROM definitions
UNION ALL SELECT 'examples', count(*) FROM examples;

SELECT spelling FROM words WHERE spelling IN ('bank', 'river');
SELECT d.def_tgt, e.ex_src, e.ex_tgt
FROM words w
JOIN word_poses p ON p.word_id = w.word_id
JOIN definitions d ON d.word_pos_id = p.pose_id
LEFT JOIN examples e ON e.def_id = d.def_id
WHERE w.spelling = 'bank'
ORDER BY d.def_id, e.exp_id
LIMIT 12;
```

确认表数量与 dry-run 输出相符，且 `bank` 能查到多个释义后，再用应用验收查词、多义词选择、例句和加入学习。

## 常见问题

- **unique violation on spelling**：目标数据库已有不同 ID 的同拼写单词。停止操作，确认是否选错了演示库或已有词库，不要删数据来绕过。
- **foreign key violation**：文件记录没有按 type 0、1、2、3 分组，或上游文件缺少关联记录。导入器要求这个顺序，以便父表先于子表写入。
- **连接失败**：核对 PostgreSQL 已由你启动、端口可达、数据库用户有建表后的写入权限，以及 `DATABASE_URL`。
- **读取文件失败**：确认仓库根目录存在 `tmp/dictionary.jsonl`。

离线检查、数据库 dry-run 和正式导入应分步执行，每一步都先核对结果。
