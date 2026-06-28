# 教师备课系统 - 前端

前端使用 [Vite](https://vitejs.dev/)、[React](https://reactjs.org/)、[TypeScript](https://www.typescriptlang.org/)、[TanStack Query](https://tanstack.com/query)、[TanStack Router](https://tanstack.com/router) 和 [Tailwind CSS](https://tailwindcss.com/) 构建。

## 环境要求

- [Bun](https://bun.sh/)（推荐）或 [Node.js](https://nodejs.org/)

## 快速开始

```bash
bun install
bun run dev
```

* 然后在浏览器中打开 http://localhost:5173/。

注意：这个实时开发服务器不在 Docker 内运行，这是推荐的本地开发工作流。确认前端开发完成后，可以构建前端 Docker 镜像并启动，在类似生产环境的环境中进行测试。但每次更改都构建镜像的效率不如使用热重载的本地开发服务器。

查看 `package.json` 文件了解其他可用选项。

### 移除前端

如果你只开发 API 并想移除前端：

* 删除 `./frontend` 目录。
* 在 `compose.yml` 文件中，删除 `frontend` 整个服务段落。
* 在 `compose.override.yml` 文件中，删除 `frontend` 和 `playwright` 整个服务段落。

完成，你现在有一个纯 API 应用。🤓

---

如果需要，也可以从以下文件中删除 `FRONTEND` 相关环境变量：

* `.env`
* `./scripts/*.sh`

但这只是清理，保留它们也不会有任何影响。

## 生成客户端 SDK

### 自动生成

* 激活后端虚拟环境。
* 在项目根目录运行脚本：

```bash
bash ./scripts/generate-client.sh
```

* 提交更改。

### 手动生成

* 启动 Docker Compose。

* 从 `http://localhost/api/v1/openapi.json` 下载 OpenAPI JSON 文件，保存为 `frontend` 目录下的 `openapi.json`。

* 生成前端客户端：

```bash
bun run generate-client
```

* 提交更改。

注意：每次后端变更（OpenAPI 模式变化）后，都需要重新执行以上步骤来更新前端客户端。

## 使用远程 API

如需使用远程 API，可以在 `frontend/.env` 文件中设置环境变量 `VITE_API_URL`：

```env
VITE_API_URL=https://api.my-domain.example.com
```

运行前端时，将使用该 URL 作为 API 的基础地址。

## 代码结构

前端代码结构如下：

* `frontend/src` — 前端主代码
* `frontend/src/assets` — 静态资源
* `frontend/src/client` — 自动生成的 OpenAPI 客户端
* `frontend/src/components` — 各类组件
* `frontend/src/hooks` — 自定义 Hooks
* `frontend/src/routes` — 路由和页面

## Playwright 端到端测试

前端包含基于 Playwright 的端到端测试。运行测试前需要先启动 Docker Compose：

```bash
docker compose up -d --wait backend
```

然后运行测试：

```bash
bunx playwright test
```

也可以在 UI 模式下运行测试，查看浏览器交互过程：

```bash
bunx playwright test --ui
```

停止并清理 Docker Compose 及测试数据：

```bash
docker compose down -v
```

修改测试时，进入 tests 目录编辑现有测试文件或添加新文件。

更多信息请参考 [Playwright 官方文档](https://playwright.dev/docs/intro)。
