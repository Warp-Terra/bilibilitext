# AGENTS.md — 项目协作约定

## 项目简介

Bili2Text Desktop — 将 Bilibili 视频转文字的 Windows 桌面应用。目标是免安装绿色版，双击即用，面向普通用户。

## 技术栈

- **桌面壳**：Electron
- **前端 UI**：React + TypeScript + Vite
- **Python 后端**：复用 `lanbinleo/bili2text` 核心转写逻辑，通过 FastAPI 提供本地 API
- **打包**：electron-builder（Electron 侧），PyInstaller（Python 侧）
- **CI/CD**：GitHub Actions（windows-latest）

## 开发环境

- 日常开发：WSL 中写代码、跑单元测试
- 集成验证：Windows 环境下测试 Electron + Python backend 联调
- 最终构建：GitHub Actions `windows-latest`

## 目录结构

```text
/
├── AGENTS.md                # 本文档
├── README.md                # 项目介绍
├── LICENSE                  # MIT License（含上游 attribution）
├── docs/                    # 长期稳定的项目级文档
│   ├── ARCHITECTURE.md
│   ├── DEVELOPMENT.md
│   ├── UPSTREAM.md
│   ├── ROADMAP.md
│   ├── PACKAGING.md
│   └── RELEASE.md
├── specs/                   # 短期任务的设计和计划
│   └── 001-project-bootstrap/
│       ├── plan.md
│       └── design.md
├── apps/
│   ├── desktop/             # Electron 桌面壳
│   └── backend/             # Python 后端
├── vendor/                  # 上游项目导入（bili2text 核心）
├── bin/                     # 第三方二进制（ffmpeg.exe 等）
└── .github/
    └── workflows/
        └── build.yml        # GitHub Actions 构建流水线
```

## 协作规则

### 语言
- 所有文档、注释、提交信息用**中文**。
- 代码标识符（变量名、函数名、类名）用英文。

### 提交规范
- 细粒度提交，一个功能点一个 commit。
- 提交信息格式：`<类型>: <简短描述>`
- 类型：`feat` `fix` `docs` `refactor` `build` `test` `chore`

### 禁止事项
- 不要在业务逻辑中写死路径（`C:\...` `/home/...`），统一通过环境变量或 AppConfig 获取。
- 不要将 API Key、密钥、cookie 写入代码或提交到仓库。
- 不要将大型模型文件、二进制依赖提交到 Git。
- 不要在 Python 后端直接调用 GUI 或 Electron API。
- 不要重写上游 bili2text 的下载/转写核心逻辑，除非有明确 bug。

### 常用命令

```bash
# 前端开发
cd apps/desktop && pnpm run dev

# 构建前端
cd apps/desktop && pnpm run build

# Python 后端开发
cd apps/backend && PYTHONPATH="" uv run uvicorn main:app --reload

# 运行测试（需要清空 PYTHONPATH 以避免 ROS 干扰）
cd apps/backend && PYTHONPATH="" uv run python -m pytest -v

# 构建 Python 后端 exe
cd apps/backend && uv run pyinstaller build.spec

# 完整打包
pnpm run package
```

### 路径约定

Python 后端通过以下环境变量获取路径（由 Electron 主进程注入）：

| 变量 | 含义 |
|---|---|
| `B2T_APP_DIR` | 程序根目录 |
| `B2T_DATA_DIR` | 数据目录（默认 `./data/`） |
| `B2T_BIN_DIR` | 二进制目录（默认 `./bin/`） |
| `B2T_MODELS_DIR` | 模型目录（默认 `./models/`） |

### 上游关系

本项目复用 `lanbinleo/bili2text` 的以下模块：
- `src/b2t/pipeline.py`
- `src/b2t/downloaders/`
- `src/b2t/transcribers/`
- `src/b2t/tasks.py`
- `src/b2t/database.py`
- `src/b2t/library.py`

不直接复用的部分：
- `src/b2t/window_app.py`（Tk 界面）
- `src/b2t/cli.py`（CLI 入口）
- `src/b2t/bootstrap.py`（命令行向导）
- `src/b2t/templates/`（Web 模板）
