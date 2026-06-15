# 005-local-whisper-integration — 本地文件 Whisper 转写接入

> **状态**：计划阶段
> **目标**：打通本地音频/视频文件 → 真实 Whisper 转写的完整链路，替换 fake provider 为真实转写。在 CPU-only 开发环境下安全运行，补齐依赖检查和友好错误提示。
> **前提**：004-progress-and-result-ui 已完成（进度条、轮询优化、进度模型已对齐，15 前端测试 + 11 后端测试通过）。

## 任务目标

1. 本地音频文件走真实 Whisper 转写，替换 fake 占位。
2. 本地视频文件走 ffmpeg 提取音频 → Whisper 转写。
3. 全流程支持 CPU-only 环境（无 GPU）。
4. 默认模型从 `small` 调整为 `tiny`，保证 CPU 开发验证速度。
5. 补齐依赖/模型/凭证缺失时的友好错误提示。
6. 将 `fake` provider 从 `tests/fakes.py` 移出，放到 `services/` 作为测试/降级用 provider。
7. 后端补齐 Whisper readiness 检查 API。
8. 前端 model 下拉框改为可用模型列表，避免用户盲输。

## 当前前提

| 组件 | 状态 |
|---|---|
| 后端 `b2t_adapter.build_pipeline` | whisper/volcengine/fake 分支已实现 |
| 后端 `TranscriptionService` | 通过 ProgressReporter 回调驱动，线程安全 |
| 后端测试 | 11 passed（fake provider + progress 模型） |
| 前端测试 | 15 passed（API client + polling） |
| 前端 model 选择 | 自由文本输入框，不校验有效性 |
| Whisper 依赖 | `pyproject.toml` 中 `whisper` extra 已定义（`openai-whisper>=20240930`） |
| fake provider | 从 `tests.fakes` 导入，不适用于生产代码 |
| ffmpeg | 系统 PATH 中可用（WSL 开发环境） |
| CPU-only 环境 | 当前开发机无 GPU |

## 不做

- 不做 B站链接下载、yt-dlp 集成（留到后续任务）
- 不做火山引擎真实调用（保留配置结构，只做可用性检查/提示）
- 不做 WebSocket 进度推送
- 不做模型自动下载 UI（Whisper 首次运行时自动下载模型到缓存目录是预期行为，这是 `openai-whisper` 的默认特性）
- 不做 GPU 优化/检测（CPU-only 优先，GPU 留给后续）
- 不做批量输入支持
- 不做文件选择器（Electron dialog）
- 不做 PyInstaller / Windows 打包
- 不做历史记录页
- 不引入 React Testing Library / jsdom

## 关键设计决策

### Whisper 模型默认值：调整为 `tiny`

**当前**：前端 model 默认值 `small`，后端 provider config 默认 `small`。

**调整为**：全链路默认 `tiny`。

理由：
- CPU-only 环境下 `small` 太慢，影响开发验证循环速度。
- `tiny` 在 CPU 上也很快（几秒~十几秒），适合 smoke test。
- 用户后续可以通过配置/设置页切换模型，005 阶段先保证基础流程通畅。

**影响范围**：
- 后端 `api/config.py` 中 `ProviderConfig.model` 默认值
- 前端 `Home` 组件中 `model` state 初始值
- 首次启动向导中 `ProviderConfig` 的 `model` 字段
- 后端 `b2t_adapter.py` 中 `LocalWhisperTranscriber(model=...)` 参数

### CPU-only 环境支持

`LocalWhisperTranscriber` 上游代码已处理：
- 检测 `torch.cuda.is_available()` → `False` 时 `device="cpu"`
- CPU 模式下 `fp16=False`
- 无需额外适配代码

005 只需保证：
- 开发/测试环境不安装 CUDA 依赖（当前 WSL 已满足）
- 首次导入 `whisper` 时 `torch` 会自动跟随安装
- 模型文件首次下载到 `~/cache/whisper/`（由 `openai-whisper` 库管理，无需我们处理）

### ffmpeg 依赖——音频提取必需

本地视频文件转写需要 ffmpeg 提取音频（`B2TPipeline._extract_audio`）。005 需要：

1. 后端新增 `GET /api/health/dependencies` 端点，返回 ffmpeg 是否可用、路径。
2. 前端在 Home 提交前检查依赖状态，如果 ffmpeg 不可用，给用户友好提示。
3. 开发阶段 WSL 中通过 `shutil.which("ffmpeg")` 检测。

### 友好错误体系

005 引入三个层次的“不可用”状态，前端要能区分：

| 层次 | 检测方式 | 用户提示 |
|---|---|---|
| 依赖缺失 | `import whisper` 失败 | "Whisper 未安装，请运行 `uv sync --extra whisper`" |
| 模型未就绪 | 模型文件不存在 | 由 `openai-whisper` 自动下载（首次运行较慢），前端显示 `transcribing` 进度 |
| 凭证缺失 | 火山 access_key 等为空 | "请先在设置中配置火山引擎 API 凭证" |
| ffmpeg 缺失 | `shutil.which("ffmpeg")` 为 None | "未检测到 ffmpeg，无法提取音频" |

后端错误消息用中文，前端直接展示（已在 003 中实现）。

### fake provider runtime 化

**当前**：`build_pipeline` 中 `from tests.fakes import FakeTranscriber, FakeDownloader`。

**005 改造**：将 `FakeTranscriber` 和 `FakeDownloader` 移到 `apps/backend/services/fake_provider.py`（新建文件），避免生产代码 import `tests`。

- 原 `tests/fakes.py` 删除，改为从 `services.fake_provider` 导入。
- `test_tasks.py` 中的 `from tests.fakes import ...` 改为 `from services.fake_provider import ...`。
- `b2t_adapter.py` 中的 `from tests.fakes import ...` 改为 `from services.fake_provider import ...`。

### 前端 model 选择改为下拉

当前 Home 的 model 输入是自由文本 `<input>`。005 改为根据所选 provider 显示可用模型列表。

- `fake` → `["fake"]`
- `whisper` → `["tiny", "base", "small", "medium", "large"]`
- `volcengine` → `["bigmodel"]`

实现：在 `api.ts` 中定义 `PROVIDER_MODELS` 常量映射。

### Whisper pipeline 的音频格式约束

当前 fake pipeline 接受任意 WAV 文件（包括仅含 `\x00` 字节的空文件）。真实 Whisper 需要有效的音频数据，否则会在 `model.transcribe()` 时抛异常。

005 测试中：使用 `subprocess.run(["ffmpeg", ...])` 生成一个真正的 1 秒静音 WAV（16kHz 16-bit mono PCM），避免测试因无效音频而失败。

---

## 任务拆分

### Task 0: fake provider runtime 化

**目标**：将 `FakeTranscriber` 和 `FakeDownloader` 移出 `tests/`，放到 `services/` 作为运行时模块。

**需要做的**：

- 新建 `apps/backend/services/fake_provider.py`，从 `tests/fakes.py` 复制代码。
- 修改 `apps/backend/b2t_adapter.py`：把 `from tests.fakes import ...` 改为 `from services.fake_provider import ...`。
- 修改 `apps/backend/tests/test_tasks.py`：把 `from tests.fakes import ...` 相关 import 改为从 `services.fake_provider`。
- 删除 `apps/backend/tests/fakes.py`（内容已迁移）。
- 验证：后端 11 个测试仍然全部通过。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/backend/services/fake_provider.py` | 新建 |
| `apps/backend/b2t_adapter.py` | 修改 import |
| `apps/backend/tests/test_tasks.py` | 修改 import |
| `apps/backend/tests/fakes.py` | 删除 |

---

### Task 1: Whisper 依赖检查和 readiness API

**目标**：后端新增依赖检测 API，前端可以查询 ffmpeg/Whisper 是否可用。

**需要做的**：

- 新建 `apps/backend/api/health.py`（如果不存在）或扩展 `main.py` 的现有 health 路由：
  - `GET /api/health` 扩展返回 `ffmpeg_available: bool`、`whisper_available: bool`。
  - 不在此端点做昂贵的模型加载，只 import 检查。

- `apps/backend/b2t_adapter.py` 中新增 `check_whisper_available()` 函数：
  - `import whisper` 成功 → `True`，失败 → `False`。

- `apps/backend/b2t_adapter.py` 中 `check_ffmpeg()` 已存在，无需改动。

- 后端测试新增：验证 `/api/health` 返回 `ffmpeg_available` 和 `whisper_available` 字段。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/backend/api/health.py` 或 `main.py` | 修改，扩展 health 响应 |
| `apps/backend/b2t_adapter.py` | 新增 `check_whisper_available()` |
| `apps/backend/tests/test_health.py` | 新增测试断言 |

---

### Task 2: 调整默认模型为 `tiny` 并更新前端 model 选择

**目标**：全链路默认模型从 `small` 改为 `tiny`，前端 model 改为下拉选择。

**需要做的**：

- `apps/backend/api/config.py` 中 `ProviderConfig.model` 默认值从 `"small"` 改为 `"tiny"`。
- `apps/desktop/src/renderer/src/App.tsx` Home 组件中 `model` state 初始值从 `"small"` 改为 `"tiny"`。
- `apps/desktop/src/renderer/src/api.ts` 中新增 `PROVIDER_MODELS` 常量：
  ```typescript
  export const PROVIDER_MODELS: Record<string, string[]> = {
    fake: ['fake'],
    whisper: ['tiny', 'base', 'small', 'medium', 'large'],
    volcengine: ['bigmodel'],
  }
  ```
- `Home` 组件中 model 输入从 `<input type="text">` 改为 `<select>`，选项根据 `PROVIDER_MODELS[provider]` 动态生成。
- 首次启动向导中 `ProviderConfig` 的 `model` 字段同步改为 `"tiny"`。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/backend/api/config.py` | 修改默认值 |
| `apps/desktop/src/renderer/src/api.ts` | 新增 `PROVIDER_MODELS` |
| `apps/desktop/src/renderer/src/App.tsx` | 修改 Home model 选择 + 向导默认值 |

---

### Task 3: 前端 provider readiness 提示

**目标**：用户在 Home 选择不同 provider 时，前端展示该引擎是否可用、缺少什么。

**需要做的**：

- `apps/desktop/src/renderer/src/App.tsx` Home 组件：
  - 初始化时调用 `GET /api/health` 获取 `ffmpeg_available`、`whisper_available`。
  - 在 provider 下拉框下方显示 readiness 提示：
    - 选择 `whisper` 但 `whisper_available` 为 `false` → "Whisper 未安装，请运行 `uv sync --extra whisper`"
    - 选择 `volcengine` 但提供者配置无凭证 → "请先在设置中配置火山引擎 API 凭证"
    - 源文件为视频格式（`.mp4` 等）且 `ffmpeg_available` 为 `false` → "未检测到 ffmpeg，无法提取音频"
  - 提示用 `.task-error` 样式展示（黄色/橙色变体，非红色）。

- `apps/desktop/src/renderer/src/api.ts`：
  - `BackendClient` 新增 `getHealth(): Promise<HealthResponse>` 方法。
  - 新增 `HealthResponse` 类型：
    ```typescript
    export interface HealthResponse {
      status: string
      ffmpeg_available: boolean
      whisper_available: boolean
    }
    ```

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/api.ts` | 新增类型和方法 |
| `apps/desktop/src/renderer/src/App.tsx` | 修改 Home |
| `apps/desktop/src/renderer/src/App.css` | 新增 readiness 提示样式 |

---

### Task 4: Whisper 转写验证测试

**目标**：用真实 Whisper 跑转写测试，验证本地链路完整。

**需要做的**：

- `apps/backend/tests/test_tasks.py` 新增测试：
  - 用 ffmpeg 生成 1 秒 16kHz 16-bit mono PCM WAV（静音或简单音调）。
  - 提交 source 为生成 WAV 路径，provider `whisper`，model `tiny`。
  - 轮询到 `completed`，验证 `result_text` 不为空（静音 WAV 转写结果可能为空，这符合 Whisper 预期）。
  - 验证 stage 流转包含 `transcribing`。

- 测试前置条件：
  - 确保测试环境中 `openai-whisper` 已通过 `uv sync --extra whisper` 安装。
  - 首次运行测试时 `whisper.load_model("tiny")` 会自动下载模型文件（~72MB），需在测试注释中说明。

- 如果测试环境无法安装 Whisper（如 Python 版本不兼容），测试标记为 `@pytest.mark.skip` 并用 `importlib.util.find_spec("whisper")` 条件跳过。

- 后端测试预期总数：≥13（11 原有 + 新增 whisper 测试）。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/backend/tests/test_tasks.py` | 新增 whisper 测试 |

---

### Task 5: 前端类型和 API 测试更新

**目标**：覆盖 Task 2/3 引入的新类型和方法。

**需要做的**：

- `apps/desktop/src/renderer/src/api.test.ts` 新增测试：
  - `PROVIDER_MODELS` 的 `whisper` 列表包含 `["tiny", "base", "small", "medium", "large"]`。
  - `HealthResponse` 类型验证。

- 前端测试预期总数：≥16（15 原有 + 新增）。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/api.test.ts` | 新增测试 |

---

### Task 6: 测试与验证

**目标**：确保新增代码有测试覆盖，现有测试不退化。

**验证命令**：

```bash
# 前端测试
cd apps/desktop && npx vitest run

# 前端类型检查
cd apps/desktop && npx tsc --noEmit

# 前端构建
cd apps/desktop && npx electron-vite build

# 后端测试
cd apps/backend && PYTHONPATH="" uv run python -m pytest -q
```

**预期**：
- 前端测试：≥16 个
- 后端测试：≥13 个（不含 whisper 时为 11；含 whisper 时为 13+）
- `tsc --noEmit` 零错误
- `electron-vite build` 成功

**手动验证（WSL）**：
- 安装 Whisper：`cd apps/backend && uv sync --extra whisper`
- 生成测试音频：`ffmpeg -f lavfi -i "sine=frequency=440:duration=5" -ar 16000 -ac 1 -sample_fmt s16 /tmp/test_tone.wav`
- 启动后端 + 前端 dev 模式。
- 在 Home 输入 `/tmp/test_tone.wav`，选择 provider `whisper`，model `tiny`，点击"开始转写"。
- 验证：进度条出现 → 阶段显示"识别语音"→ 完成 → 结果展示转写文本。
- 验证本地视频路径：输入一个存在的小 `.mp4` 文件，选择 `whisper` → `tiny`，确认 ffmpeg 提取 + Whisper 转写完整。

---

### Task 7: 文档同步

**目标**：更新 roadmap、开发文档、本计划状态。

**需要更新的文档**：
- `docs/ROADMAP.md`：
  - 勾选"本地音视频文件转写"为完成。
  - 不勾选"B站链接转写（火山引擎 + Whisper）"——005 不做 B站下载，也不做火山真实调用。
  - 将"B站链接转写"拆分为"B站链接下载"和"火山引擎转写"，标注为 005 未覆盖。
- `docs/DEVELOPMENT.md`：
  - 增加 Whisper 安装说明：`uv sync --extra whisper`。
  - 说明开发验证用 `tiny` 模型，CPU 机器也适用。
- `specs/005-local-whisper-integration/plan.md`：
  - 状态改为"已完成"。
  - 验收标准全部勾选。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `docs/ROADMAP.md` | 修改 |
| `docs/DEVELOPMENT.md` | 修改 |
| `specs/005-local-whisper-integration/plan.md` | 修改 |

---

## 验收标准

- [ ] `FakeTranscriber` / `FakeDownloader` 从 `tests/fakes.py` 迁移到 `services/fake_provider.py`。
- [ ] `b2t_adapter.py` 和测试代码不再 import `tests.fakes`。
- [ ] `GET /api/health` 返回 `ffmpeg_available` 和 `whisper_available`。
- [ ] 全链路默认模型为 `tiny`（后端 config、前端 Home、向导）。
- [ ] 前端 model 选择改为下拉框，选项按 `PROVIDER_MODELS[provider]` 生成。
- [ ] 前端在 provider 不可用时展示 readiness 提示。
- [ ] 后端 whisper 测试通过（Whisper 已安装时），或安全跳过（未安装时）。
- [ ] 后端 fake provider 测试全部通过（11 个原有测试不退化）。
- [ ] 前端测试 ≥16 个全部通过。
- [ ] `tsc --noEmit` 通过。
- [ ] `electron-vite build` 构建成功。
- [ ] `docs/ROADMAP.md` 本地文件转写标记完成。
- [ ] `docs/DEVELOPMENT.md` 包含 Whisper 安装和验证说明。
- [ ] 手动验证：本地音频 + whisper tiny 可以完整转写并展示结果。

---

## 后续任务预览（006+）

| 任务 | 说明 |
|---|---|
| 006-bilibili-download-integration | B站链接下载（yt-dlp），网络、cookies、反爬处理 |
| 007-volcengine-integration | 火山引擎真实转写接入 |
| 008-windows-portable-packaging | PyInstaller + electron-builder + GitHub Actions |
| 009-settings-page | 设置页：引擎配置、API Key 管理、模型选择、代理 |
| 010-history-and-batch | 历史记录页、批量输入支持 |
