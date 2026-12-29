# 阅读与词义学习系统前端

前端使用 React、TypeScript、Ant Design 和 Vite。在仓库根目录执行以下命令。

```powershell
pnpm --dir web install --frozen-lockfile
pnpm --dir web dev
```

打开 Vite 输出的本地地址。开发服务器将 `/v1` 和 `/healthz` 转发到 `http://localhost:8000`，需另行[启动后端](../server/README.md)。用两个独立浏览器会话分别登录教师和学生。

## 验证

浏览器测试从 `web/dist` 加载页面，模拟接口响应。首次运行需安装 Playwright 对应的 Chromium。更改前端后先重新构建。

```powershell
pnpm --dir web exec playwright-core install chromium
pnpm --dir web lint
pnpm --dir web build
pnpm --dir web test:classes
pnpm --dir web test:invites
pnpm --dir web test:questions
pnpm --dir web test:study
```

联调步骤见[后端说明](../server/README.md)，手工验收见[用户验收指南](../docs/reading-tasks/user-acceptance.md)。
