# ARCHITECTURE.md — 总体架构

## 概述

Bili2Text Desktop 采用 **Electron 桌面壳 + React 前端 + Python 后端** 三层架构。

```
Bili2Text.exe（Electron Main Process）
  │
  ├─ 启动 Python 后端进程（bili2text-backend.exe）
  │     │
  │     └─ FastAPI 本地 HTTP API（127.0.0.1:随机端口）
  │
  └─ 打开 Electron BrowserWindow
        │
        └─ React 前端（Renderer Process）
              │
              ├─ 首次启动向导页
              ├─ 主界面（输入/选择引擎/进度/结果）
              ├─ 历史记录页
              └─ 设置页
              │
              └─ 通过 BackendClient（REST + polling）调用 Backend API；WebSocket 延后
```

## 进程通信

### Electron Main ↔ React Renderer
- Electron IPC（contextBridge/preload）用于文件对话框、打开文件夹等原生操作。
- 主进程管理 Python 后端生命周期。

### React Renderer → Python Backend
- REST API（HTTP）：配置读写、任务提交、任务查询。前端通过 `api.ts` 的 `BackendClient` 封装 HTTP 调用。
- 任务进度：当前通过 REST 轮询 `GET /api/tasks/{id}` 查询状态；后续扩展为 WebSocket 实时推送。
- 端口随机分配，启动时由 Backend 写入临时文件，Electron 读取后传给 Renderer。

### Python Backend ↔ 转写核心
- 直接调用 `bili2text` 的 `B2TPipeline` 模块。
- 我们自己实现了 `TranscriptionService` 管理任务生命周期，后台线程执行转写。
- 不做额外进程隔离。

## 数据流

```
用户输入 B站链接 / 本地文件
  → React 前端
  → POST /api/tasks/transcribe
  → Python TranscriptionService
  → yt-dlp 下载视频 / 本地文件直接读取
  → ffmpeg 提取音频（bin/ffmpeg.exe）
  → Whisper / SenseVoice / 火山引擎转写
  → 结果写入 data/workspace/transcripts/
  → GET /api/tasks/{id} 轮询进度 → React 显示
  → 结果返回前端展示
```

## 目录结构（发布绿色版）

```text
Bili2Text/
├── Bili2Text.exe               # Electron 主程序
├── resources/app/              # Electron 前端资源
├── backend/
│   └── bili2text-backend.exe   # Python 后端（PyInstaller 打包）
├── bin/
│   ├── ffmpeg.exe
│   └── ffprobe.exe
├── data/                       # 用户数据（运行时创建）
│   ├── config.json
│   ├── app.db
│   ├── logs/
│   └── workspace/
│       ├── downloads/
│       ├── audio/
│       ├── transcripts/
│       │   ├── original/
│       │   └── edited/
│       └── metadata/
├── models/                     # 模型目录（按需下载/导入）
│   ├── whisper/
│   └── sensevoice/
└── engines/                    # 可选引擎包（按需安装）
    ├── whisper/
    └── sensevoice/
```

## 关键技术决策

| 决策 | 理由 |
|---|---|
| Electron 而非 PySide6 | 界面更像正式产品，跨平台 UI 复用率高 |
| Python 后端独立进程 | 隔离转写依赖，避免 Electron 打包 Python 和 AI 依赖 |
| 数据写入 `./data/` | 绿色版，用户可整体搬走 |
| ffmpeg 内置到 `./bin/` | 普通用户不需要自己安装 ffmpeg |
| GitHub Actions 构建 | 统一打包环境，避免本地环境差异 |
| 暂不做安装包 | 优先绿色版体验，后续可加 |
