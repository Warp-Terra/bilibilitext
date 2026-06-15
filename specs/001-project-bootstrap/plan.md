# 001-project-bootstrap — 项目骨架搭建

> **状态**：已完成
> **目标**：搭建 Electron + React + Python 项目骨架，完成文档体系，引入上游 bili2text 核心代码。

## 任务目标

1. 创建完整的项目目录结构
2. 初始化 Electron + React + TypeScript 前端项目
3. 初始化 Python FastAPI 后端项目
4. 引入上游 bili2text 核心代码
5. 编写首次启动向导页
6. 编写后端 health/config API
7. 打通 Electron → Backend 基本通信

## 任务拆分

### Task 1: 创建项目目录结构

```bash
mkdir -p apps/desktop/src apps/backend/api apps/backend/services
mkdir -p apps/backend/tests
mkdir -p bin
mkdir -p vendor
mkdir -p .github/workflows
```

### Task 2: 初始化前端项目（Electron + React）

- 使用 `electron-vite` 或 `Vite + electron-builder` 初始化 `apps/desktop/`。
- 安装 React、TypeScript、Vite、electron、electron-builder。
- 配置基础 `electron-builder.yml`。
- 创建 `main.js`（Electron 主进程）和 `preload.js`。

### Task 3: 初始化后端项目（Python FastAPI）

- 在 `apps/backend/` 创建 `pyproject.toml`。
- 安装 FastAPI、uvicorn、pydantic 等基础依赖。
- 创建 `main.py`，提供 `/health` 和 `/api/config` 接口。
- 编写基础测试。

### Task 4: 引入上游 bili2text 核心

- 将上游核心模块复制到 `vendor/bili2text-core/`，作为普通源码管理（非 git submodule）。
- 适配路径，增加 `B2T_APP_DIR`、`B2T_DATA_DIR`、`B2T_BIN_DIR` 环境变量读取。
- 将上游核心模块挂载到 Python path。

### Task 5: 首次启动向导页

- React 组件：语言选择、数据目录说明、引擎选择。
- 通过 API 保存配置到 `data/config.json`。

### Task 6: Electron ↔ Backend 通信

- Electron 主进程负责启动/关闭 Python backend 进程。
- 把 backend 端口写入临时文件，Electron 读取后传给前端。
- 前端通过 fetch 调用后端 API。

## 验收标准

- [x] 项目目录结构创建完成
- [x] `pnpm run dev` 可启动 Electron 窗口
- [x] `uv run uvicorn main:app` 可启动 Python backend
- [x] `/health` 返回 `{"status": "ok"}`
- [x] Electron 窗口可调用 `/health` 并显示结果
- [x] 关闭 Electron 时 backend 进程被清理
- [x] 所有文档文件已创建
