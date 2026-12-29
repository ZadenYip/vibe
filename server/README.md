# 阅读与词义学习系统后端

后端使用 Python 3.14、FastAPI、PostgreSQL 和 Redis。安装 uv 和 Docker 后，在仓库根目录执行以下命令。

```powershell
docker compose -f docker/compose.yml up -d pg redis
Set-Location server
uv sync --locked
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

按[环境示例](.env.example)核对本机数据库和 Redis 配置。未配置模型也可以阅读、查词、建卡和复习。已有库需先确认 `generated_examples` 表存在，按[环境准备](../docs/reading-tasks/manual-acceptance.md#开始前)检查数量约束。缺表时执行 003 脚本，已有旧三句约束时执行 004 升级脚本。

在 `server` 目录启动接口服务，另开终端[启动前端](../web/README.md)。

```powershell
.\.venv\Scripts\python.exe -m uvicorn main:app --app-dir src --reload --reload-dir src
```

## 验证

在 `server` 目录执行。测试用 Docker 启动隔离的 PostgreSQL 和 Redis。第二条命令单独运行师生浏览器联调，需要先构建前端并安装 Chromium。模型响应由测试模拟。

```powershell
uv run --locked pytest -q
uv run --locked pytest -q tests/reading_flow.py
```

接口与业务约定见[阅读任务文档](../docs/reading-tasks/api.md)。
