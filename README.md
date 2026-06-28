# 教师备课系统

基于 FastAPI 全栈模板构建的智能教师备课平台，集成了知识图谱、AI 大模型和 RAG 检索增强生成，帮助教师高效完成备课工作。

## 功能特性

### 核心业务
- 📚 **教案管理** — 创建、编辑、管理教案，关联知识点，支持教学目标与教学过程的结构化存储
- 🧠 **知识图谱** — 知识点节点管理，支持前置/包含/相关三种关系类型，Neo4j 图数据库存储与高效子图查询
- 📄 **文档解析** — 上传 PDF / DOCX / PPTX 文件，自动解析提取文本内容，关联知识点
- 🎯 **学科与教材** — 学科 → 教材 → 章节三级树形结构管理，贴合实际教学场景
- 📅 **课程表** — 每周课程安排管理
- ✅ **学习任务** — 待办任务与学习计划管理
- 🔔 **提醒功能** — 教学日程提醒

### AI 能力
- 🤖 **AI 对话** — 集成千问（Qwen）与 DeepSeek 双大模型，支持智能问答
- 📝 **AI 总结** — 文档内容自动总结提炼
- 🔍 **RAG 检索增强生成** — 基于上传文档的向量检索，精准回答教学内容相关问题

### 技术架构
- ⚡ **FastAPI** — Python 高性能异步 Web 框架
- 🧰 **SQLModel** — ORM 与数据校验，PostgreSQL 18 关系型数据库
- 🕸️ **Neo4j 5** — 图数据库，知识图谱存储与查询
- 🔍 **Pydantic** — 数据校验与配置管理
- 🚀 **React + TypeScript** — 现代化前端，Vite 构建
- 🎨 **Tailwind CSS + shadcn/ui** — UI 组件与样式
- 🔒 **JWT 认证** — 安全的密码哈希与令牌认证
- 🐋 **Docker Compose** — 一键部署开发与生产环境
- 📬 **Mailcatcher** — 本地邮件测试
- 📞 **Traefik** — 反向代理与负载均衡，自动 HTTPS
- ✅ **Pytest + Playwright** — 后端测试与端到端测试

## 项目结构

```
├── backend/               # FastAPI 后端
│   ├── app/
│   │   ├── alembic/       # 数据库迁移
│   │   ├── api/routes/    # API 路由
│   │   ├── core/          # 配置、数据库、安全
│   │   ├── rag/           # RAG 向量存储与嵌入
│   │   ├── models.py      # ORM 模型定义
│   │   ├── crud.py        # CRUD 工具函数
│   │   └── main.py        # 应用入口
│   ├── scripts/           # 启动脚本
│   ├── tests/             # 测试
│   └── Dockerfile
├── frontend/              # React 前端
│   └── Dockerfile
├── compose.yml            # Docker Compose（生产）
├── compose.override.yml   # Docker Compose（本地开发）
├── compose.traefik.yml    # Traefik 配置
└── .env                   # 环境变量
```

## 快速开始

### 环境要求

- Docker 和 Docker Compose
- 或本地 Python 3.10+ + Node.js 20+ + PostgreSQL 18 + Neo4j 5

### 方式一：Docker Compose（推荐）

```bash
# 克隆项目
git clone <your-repo-url> teacher-prep-system
cd teacher-prep-system

# 启动所有服务（PostgreSQL、Neo4j、后端、前端、Traefik）
docker compose up -d

# 查看日志
docker compose logs -f
```

启动后访问：
- 前端页面：`http://localhost:5173`
- 后端 API 文档：`http://localhost:8000/docs`
- 数据库管理（Adminer）：`http://localhost:8080`
- Mailcatcher：`http://localhost:1080`

### 方式二：本地后端 + Docker 数据库

适用于后端代码调试场景。

```bash
# 1. 启动数据库容器
docker compose up -d db neo4j

# 2. 安装后端依赖
cd backend
uv sync

# 3. 运行数据库迁移
uv run alembic upgrade head

# 4. 创建初始超级用户
uv run python app/initial_data.py

# 5. 启动后端（热重载）
uv run fastapi run app/main.py --reload
```

### 方式三：本地前端

```bash
cd frontend
npm install
npm run dev
```

## 环境配置

修改根目录 `.env` 文件进行配置：

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PROJECT_NAME` | 项目名称 | 教师备课系统 |
| `SECRET_KEY` | 安全密钥 | `changethis`（生产必须修改） |
| `FIRST_SUPERUSER` | 初始管理员邮箱 | `1011332316@qq.com` |
| `FIRST_SUPERUSER_PASSWORD` | 初始管理员密码 | `12345678` |
| `POSTGRES_SERVER` | PostgreSQL 地址 | `localhost` |
| `POSTGRES_PORT` | PostgreSQL 端口 | `5432` |
| `POSTGRES_DB` | 数据库名 | `app` |
| `POSTGRES_USER` | 数据库用户 | `postgres` |
| `POSTGRES_PASSWORD` | 数据库密码 | `123456` |
| `NEO4J_URI` | Neo4j 连接地址 | `bolt://localhost:7687` |
| `NEO4J_USER` | Neo4j 用户 | `neo4j` |
| `NEO4J_PASSWORD` | Neo4j 密码 | `changethis123` |
| `QWEN_API_KEY` | 千问 API 密钥 | 已预填 |
| `DEEPSEEK_API_KEY` | DeepSeek API 密钥 | 已预填 |

> ⚠️ **安全提醒**：部署到生产环境前，务必修改 `SECRET_KEY`、`POSTGRES_PASSWORD`、`NEO4J_PASSWORD` 和所有 API 密钥。

### 生成安全密钥

```bash
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

## API 路由

| 模块 | 路径前缀 | 说明 |
|------|----------|------|
| 认证 | `/api/v1/login` | 用户登录、令牌获取 |
| 用户 | `/api/v1/users` | 用户注册、个人资料管理 |
| 知识点 | `/api/v1/knowledge-points` | 知识点 CRUD、知识图谱关系管理 |
| 教案 | `/api/v1/lesson-plans` | 教案管理 |
| 文档 | `/api/v1/documents` | 文件上传、解析、关联知识点 |
| AI 对话 | `/api/v1/chat` | AI 对话、文档问答 |
| AI 总结 | `/api/v1/summarize` | 内容自动总结 |
| 课程表 | `/api/v1/curriculum` | 课程安排管理 |
| 提醒 | `/api/v1/reminders` | 教学提醒 |
| 工具 | `/api/v1/utils` | 健康检查等 |

## 开发指南

- 后端开发文档：[backend/README.md](./backend/README.md)
- 前端开发文档：[frontend/README.md](./frontend/README.md)
- 部署指南：[deployment.md](./deployment.md)
- 开发环境配置：[development.md](./development.md)

## 技术栈

**后端**：Python 3.10+ · FastAPI · SQLModel · PostgreSQL 18 · Neo4j 5 · Alembic · Pydantic · JWT · Pytest

**前端**：React · TypeScript · Vite · Tailwind CSS · shadcn/ui · Playwright

**AI**：千问 Qwen-Plus · DeepSeek-Chat · RAG 向量检索

**基础设施**：Docker · Docker Compose · Traefik · GitHub Actions

---

本项目基于 [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template) 构建。

## License

MIT License
