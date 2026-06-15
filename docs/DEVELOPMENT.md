# DEVELOPMENT.md — 开发环境与流程

## 开发环境

| 环境 | 用途 |
|---|---|
| WSL (Linux) | 日常源码开发、单元测试 |
| Windows 10/11 | 集成验证、Electron 桌面测试 |
| GitHub Actions (windows-latest) | 正式构建和发布 |

## 前置依赖

### WSL 侧
- Node.js >= 20
- pnpm（推荐）或 npm
- Python 3.10–3.12
- [uv](https://docs.astral.sh/uv/)（Python 包管理）
- ffmpeg（用于后端测试）

### Windows 侧（验证环境）
- Node.js >= 20
- Windows-build-tools 或 Visual Studio Build Tools（用于编译 native 模块）
- ffmpeg.exe（用于集成测试）

## 项目初始化

```bash
# 克隆项目
git clone <repo-url>
cd bilibilitext

# 安装前端依赖
cd apps/desktop
pnpm install

# 安装后端依赖
cd ../backend
uv sync --extra whisper --extra volcengine

# 导入上游 bili2text 核心（首次）
# 上游源码已直接存放在 vendor/bili2text-core/，无需额外操作
```

## WSL vs Windows 开发说明

当前开发环境为 WSL（Linux），后端和测试均可在 WSL 内直接运行。

| 场景 | WSL | Windows |
|---|---|---|
| 后端开发（`uvicorn`） | 直接运行 | 需 Windows Python + `uv` |
| 后端测试（`pytest`） | 直接运行 | 需 Windows Python + `uv` |
| 前端 typecheck/build/test | 直接运行 | 直接运行 |
| Electron 窗口（`pnpm run dev`） | 需要 WSLg（Windows 11） | 直接运行 |
| 最终打包（`pnpm run package`） | 不可用 | 仅 Windows 环境可用 |

开发模式下 Electron 主进程写死使用 Linux Python 路径（`.venv/bin/python3`），如需在 Windows 原生跑 Electron dev，需修改 `apps/desktop/src/main/index.ts` 中 `IS_DEV` 分支对应的 backend 启动路径（`Scripts/python.exe`）。

## Whisper 开发说明

- 安装 Whisper 依赖：`cd apps/backend && uv sync --extra whisper`
- 开发验证使用 `tiny` 模型，CPU 机器也适用（首次运行会自动下载模型到 `~/.cache/whisper/`）
- Whisper 测试默认跳过（避免拖慢 CI/日常 pytest），手动运行：
  ```bash
  cd apps/backend && B2T_RUN_WHISPER_TESTS=1 PYTHONPATH="" uv run python -m pytest tests/test_tasks.py -v -k whisper
  ```
- 模型尺寸（从小到大）：`tiny` → `base` → `small` → `medium` → `large`
- `B2T_RUN_WHISPER_TESTS=1` 当前为冒烟测试：验证 Whisper 依赖安装、模型下载/加载、后端 pipeline 调用和空转写错误处理，不验证真实语音转文字质量。

## 日常开发

### 前端开发（Electron + React）

```bash
# 开发模式（热更新）
cd apps/desktop
pnpm run dev

# 构建前端
pnpm run build

# 运行前端单元测试
pnpm run test

# 类型检查
pnpm run lint
```

### 后端开发（Python API）

```bash
# 开发模式（热重载）
cd apps/backend
PYTHONPATH="" uv run uvicorn main:app --reload --host 127.0.0.1 --port 8765

# 运行测试（需要清空 PYTHONPATH 以避免 ROS 等系统环境干扰）
PYTHONPATH="" uv run python -m pytest -v

# 运行特定测试
PYTHONPATH="" uv run python -m pytest tests/test_tasks.py -v
```

### 集成测试

在 Windows 环境下：

```bash
# 启动完整应用（Electron + Backend）
cd apps/desktop
pnpm run dev
```

## 构建打包

打包必须在 Windows 环境或 GitHub Actions 中执行。

### Python Backend 构建

```bash
cd apps/backend

# PyInstaller 构建
uv run pyinstaller build.spec

# 输出: apps/backend/dist/bili2text-backend.exe
```

### Electron 构建

```bash
cd apps/desktop

# 打包为便携版
pnpm run package

# 输出: apps/desktop/release/Bili2Text-Portable-x64.zip
```

### GitHub Actions 构建

推送到 `main` 分支或打 tag 时自动触发。工作流文件在 `.github/workflows/build.yml`。

## 测试策略

| 层级 | 位置 | 说明 |
|---|---|---|
| Python 单元测试 | `apps/backend/tests/` | 转写逻辑、API、任务管理 |
| 前端 API client 测试 | `apps/desktop/src/renderer/src/` | BackendClient、polling（Vitest） |
| React 组件测试 | `apps/desktop/src/renderer/src/` | 页面组件（待引入 React Testing Library） |
| E2E 集成测试 | `apps/desktop/e2e/` | Electron 完整流程 |
| Windows 冒烟测试 | 手动 | 解压→启动→转写→退出→检查数据 |

## 调试

### Python Backend 日志
- 运行时日志输出到 `data/logs/backend.log`
- 开发模式下用 `uv run uvicorn` 直接在终端查看日志
- 设置 `B2T_LOG_LEVEL=DEBUG` 查看详细日志

### Electron DevTools
- 开发模式下按 `F12` 打开 Chrome DevTools
- 查看前端网络请求和控制台输出

### 常见问题

1. **Python 依赖缺失**：确保 `uv sync --extra ...` 包含了所需的 extras。
2. **ffmpeg 找不到**：开发模式下确保系统 PATH 中有 ffmpeg，或手动指定 `B2T_BIN_DIR`。
3. **Electron 启动后空白页**：检查 Python backend 是否成功启动，端口是否正确。
4. **yt-dlp 下载失败**：B站可能限制代理，检查 `B2T_USE_PROXY=0` 或 cookies 配置。
