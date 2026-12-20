# 本机 Compose 演示

[返回阅读任务模块](../reading-tasks.md)

默认开发流程仍使用 Vite 和手动启动的后端。`demo` 配置只在显式启用时增加 API 和 Web 服务，复用当前项目的 PostgreSQL 和 Redis。它不会执行词典导入，也不会替换已有数据卷。首次构建需要联网并占用额外内存。

## 启动与停止

仅在有资源运行容器时，从仓库根目录执行。先核对 `docker/.env` 与目标开发库的配置，已有数据库需要具备阅读、学习和复习表。新数据卷会执行已有初始化脚本，示例账号仅供本机开发使用。

```powershell
docker compose -f docker/compose.yml --profile demo up -d --build web
docker compose -f docker/compose.yml --profile demo ps
```

指定 `web` 会按依赖关系启动 PostgreSQL、Redis、API 和 Web。API 等待两个数据服务健康，Web 等待 API 的 `/healthz` 返回成功。只在容器网络中访问 API 端口 8000。浏览器打开 [本机演示页](http://localhost:8081)，可用 `WEB_PORT` 更换主机端口。登录使用带 Secure 属性的 `__Host-session_id`，本机演示请使用 localhost。此配置未提供面向外网的 HTTPS 入口。

只停止新增的两个服务，保留数据库、Redis 及其卷：

```powershell
docker compose -f docker/compose.yml --profile demo stop web api
```

## 验收

1. 请求 `/healthz` 应返回 200 和 `OK`。未登录请求 `/v1/auth/me` 应返回 401 JSON。请求不存在的 `/v1/missing` 应返回 API 的 404。
2. 打开 `/login`，登录学生账号后直接刷新 `/study` 和已有的 `/classes/<班级ID>/tasks/<任务ID>`。确认能恢复会话并加载对应界面。退出后刷新受保护页面应回到登录流程。
3. 检查任务列表分页参数和 `POST /v1/study:draw` 请求，确认同源转发保留路径、查询参数和 Cookie。
4. 请求 `/assets/missing.js` 应返回 404。页面入口需重新验证缓存，带指纹的构建资源可长期缓存。
5. 如果返回 502，检查 `docker compose -f docker/compose.yml --profile demo logs api web`，确认 API 启动及数据库连接状态。学生查词和建卡流程见[本地验收](acceptance.md#本地验收)。
