# PACKAGING.md — Windows 便携版打包方案

## 源码管理说明

上游 bili2text 核心代码直接存放在 `vendor/bili2text-core/` 中，作为普通文件提交到本仓库。
构建时不需要 submodule checkout 或额外步骤。

## 目标产物

`Bili2Text-Portable-x64.zip`

解压后的目录结构：

```text
Bili2Text/
├── Bili2Text.exe               # Electron 主程序（双击启动）
├── resources/app/              # 前端资源
├── backend/
│   └── bili2text-backend.exe   # Python 后端（一个自包含 exe）
├── bin/
│   ├── ffmpeg.exe
│   └── ffprobe.exe
├── data/                       # 首次运行自动创建
│   ├── config.json
│   ├── app.db
│   ├── logs/
│   └── workspace/
└── README.txt                  # 简单使用说明
```

## Python Backend 打包

使用 **PyInstaller** 将 Python 后端打包为单个 `bili2text-backend.exe`。

### 前置条件

- 在 Windows 环境下执行（不能在 WSL 中交叉编译）
- Python 3.10–3.12
- 安装 `[whisper, web, volcengine]` extras

### PyInstaller spec

```python
# build.spec（概要）
a = Analysis(
    ['main.py'],
    hiddenimports=[
        'uvicorn.logging',
        'uvicorn.loops',
        'uvicorn.protocols',
        'fastapi',
        'yt_dlp', 'yt_dlp.extractor', 'yt_dlp.downloader',
        'whisper', 'whisper.tokenizer',
        'funasr_onnx',
    ],
    ...
)
```

### 打包体积控制

基础后端 exe 不应包含 Whisper/SenseVoice 的模型文件和大型依赖。策略：

- 基础 exe 仅包含：FastAPI、uvicorn、yt-dlp、volcengine 客户端
- Whisper 检测机制：exe 启动时检查 whisper 模块是否可用，不可用则在设置页引导安装
- ffmpeg 单独放在 `bin/` 目录，不在 exe 中打包

### 构建命令

```bash
cd apps/backend
uv run pyinstaller build.spec
# 输出: dist/bili2text-backend.exe
```

## Electron 前端打包

使用 **electron-builder** 打包 Electron 应用。

### electron-builder 配置（概要）

```json
{
  "appId": "com.bilibilitext.desktop",
  "productName": "Bili2Text",
  "directories": {
    "output": "release"
  },
  "win": {
    "target": "portable",
    "icon": "assets/icon.ico"
  },
  "portable": {
    "artifactName": "Bili2Text-Portable-x64.zip"
  },
  "extraResources": [
    { "from": "../backend/dist/", "to": "backend/" },
    { "from": "../../bin/", "to": "bin/" }
  ],
  "files": [
    "dist/**/*",
    "preload.js"
  ]
}
```

### 构建命令

```bash
cd apps/desktop
pnpm run build           # 构建 React 前端
pnpm run electron:build  # 打包 Electron
# 输出: release/Bili2Text-Portable-x64.zip
```

## GitHub Actions 构建流水线

```yaml
name: Build

on:
  push:
    branches: [main]
    tags: ['v*']

jobs:
  build-windows:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Python
        uses: actions/setup-python@v5
        with:
          python-version: '3.11'

      - name: Install uv
        run: pip install uv

      - name: Build Python Backend
        run: |
          cd apps/backend
          uv sync --extra whisper --extra web --extra volcengine
          uv run pyinstaller build.spec

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Build Electron
        run: |
          cd apps/desktop
          pnpm install
          pnpm run build
          pnpm run electron:build

      - name: Upload Release
        uses: actions/upload-artifact@v4
        with:
          name: Bili2Text-Portable-x64
          path: apps/desktop/release/Bili2Text-Portable-x64.zip
```

## 第三方二进制管理

### ffmpeg / ffprobe

- 来源：[gyan.dev](https://www.gyan.dev/ffmpeg/builds/)（Windows 官方推荐）
- 版本：Release Essential 最新稳定版
- 放置位置：`bin/ffmpeg.exe` `bin/ffprobe.exe`
- 打包时直接复制到 zip 中
- 运行时优先检查 `{APP_DIR}/bin/ffmpeg.exe`

### 版本和证书

- ffmpeg 采用 LGPL/GPL 许可，打包时需要使用 LGPL 编译版本，或声明许可。
- 在 README 或 ABOUT 页面中注明各第三方组件的版本和许可证。

## 签名

- 第一版暂不签名，用户双击时可能遇到 SmartScreen 警告。
- 后续可考虑使用代码签名证书，提升用户信任度。
