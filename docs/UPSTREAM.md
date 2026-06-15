# UPSTREAM.md — 复用上游 bili2text 说明

## 上游项目

- 仓库：[lanbinleo/bili2text](https://github.com/lanbinleo/bili2text)
- 许可证：MIT
- 当前版本：v0.3.0

## 复用架构

本项目不直接 fork 上游仓库作为整体产品，而是将上游核心模块**复制到 `vendor/bili2text-core/`** 作为普通源码管理（非 git submodule），再在我们的 `apps/backend/` 中作为依赖调用。

```text
vendor/
  bili2text-core/           # 上游核心，直接拷贝源码（非 submodule）
    src/b2t/
      pipeline.py
      downloaders/
      transcribers/
      tasks.py
      database.py
      library.py
      config.py
      user_config.py
      factory.py
      models.py
      inputs.py
      progress.py
      i18n.py

apps/
  backend/                  # 我们的 Python 后端
    main.py                # FastAPI 入口
    app_config.py          # 扩展后的配置
    api/
      tasks.py             # 任务 API
      library.py           # 转写库 API
      config.py            # 配置 API
    services/
      runner.py            # 后端生命周期管理
    tests/
    pyproject.toml         # 依赖 vendor/bili2text-core
```

## 复用哪些模块

| 模块 | 文件 | 复用方式 |
|---|---|---|
| 核心转写流程 | `pipeline.py` | 直接复用，适配绿色版路径 |
| 下载器 | `downloaders/ytdlp.py` | 直接复用，增加 cookie/代理支持 |
| 转写引擎 | `transcribers/whisper_local.py` | 直接复用 |
| 转写引擎 | `transcribers/sensevoice_local.py` | 直接复用 |
| 转写引擎 | `transcribers/volcengine.py` | 直接复用 |
| 任务管理 | `tasks.py` | 直接复用 |
| 数据库 | `database.py` | 直接复用 |
| 转写库 | `library.py` | 直接复用 |
| 输入解析 | `inputs.py` | 直接复用 |
| 配置结构 | `config.py`, `user_config.py` | 参考，扩展绿色版路径 |
| 工厂方法 | `factory.py` | 直接复用 |
| 数据模型 | `models.py` | 直接复用 |
| 进度汇报 | `progress.py` | 直接复用，扩展 WebSocket 推送 |
| 国际化文案 | `i18n.py` | 直接复用 |

## 不直接复用的部分及原因

| 模块 | 文件 | 原因 |
|---|---|---|
| CLI 入口 | `cli.py` | 改用 Electron GUI + 本地 API |
| Tk 桌面窗口 | `window_app.py` | 改用 Electron + React |
| 命令行向导 | `bootstrap.py` | 改用 Electron 首次启动页 |
| Web UI 模板 | `templates/` | 改用 React 组件 |
| 顶层入口 | `main.py`, `window.py` | 改用 Electron 主进程 |

## 适配修改

引入上游代码后，需要做以下适配：

### 1. 路径适配
上游默认 `Settings.from_workspace(None)` 使用 `.b2t` 作为默认工作空间目录。

我们扩展为：
- `B2T_APP_DIR`：程序根目录（Electron 传入）
- `B2T_DATA_DIR`：数据目录 `{APP_DIR}/data/`
- 默认 workspace = `{DATA_DIR}/workspace/`
- `ffmpeg` 优先从 `{APP_DIR}/bin/ffmpeg.exe` 读取

### 2. 首次启动适配
上游的 `bootstrap.py` 使用命令行 InquirerPy 交互。我们改为：
- 提供 `REST PUT /api/config` 接口
- Electron 首次启动页调用此接口
- 配置结构复用 `user_config.py` 的 `AppConfig`

### 3. 进度汇报适配
上游 `progress.py` 通过回调函数汇报。我们扩展：
- 保留原有回调机制
- 新增 WebSocket 推送进度到 Electron 前端
- 前端实时显示下载/提取/转写进度条

### 4. 引擎包策略
上游 `factory.py` 在创建 Transcriber 时直接 import，如果依赖未安装会报错。

我们改为：
- 基础包不包含 Whisper/SenseVoice 依赖
- 创建前先检查依赖可用性
- 不可用时返回明确的错误信息，引导用户在设置页安装
- 设置页面提供一键安装功能

## 上游同步策略

- 当前基线：v0.3.0，commit `1c6885b`。
- 上游核心源码直接存放在 `vendor/bili2text-core/src/b2t/`，作为普通文件加入版本管理。
- 上游有 bug 修复或新功能时，手动对比上游变更并合入。
- 我们对上游的修改如需合并回上游，通过 PR 提交。

## 许可说明

- 上游为 MIT License，本项目也采用 MIT License。
- `LICENSE` 文件中包含上游 attribution。
- `README.md` 致谢部分包含上游链接和说明。
