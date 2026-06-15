# 003-desktop-task-integration — 桌面端任务 API 对接

> **状态**：计划阶段
> **目标**：让 Electron/React 前端真正调用 002 已完成的后端任务 API，打通前端提交任务和展示结果的闭环。
> **前提**：002-backend-transcription-api 已完成（后端 /api/tasks 可用，8 个测试通过）。

## 任务目标

1. 前端主界面从静态 UI 改成可提交任务、轮询状态、展示结果的交互界面。
2. 新增前端 API client，统一封装对 Backend 的 HTTP 调用。
3. 修复 App 初始化流程中的 React state 时序问题。
4. 更新首次启动向导保存配置的格式，与后端 002 的新模型对齐。
5. 使用 `fake` provider 做端到端验证，不依赖真实 Whisper 或火山引擎。

## 当前前提

| 组件 | 状态 |
|---|---|
| 后端 `POST /api/tasks/transcribe` | 已实现 ✓ |
| 后端 `GET /api/tasks/{task_id}` | 已实现 ✓ |
| 后端 `GET /api/tasks` | 已实现 ✓ |
| 后端测试 | 8 passed ✓ |
| Electron 获取 backend port/token | 已实现 ✓ |
| 首次启动向导（前端） | 已实现（格式需要更新） |
| 前端主界面 Home | 静态 UI，无真实任务提交 ✗ |

## 不做

- 不接真实 Whisper（放到后续任务）
- 不接真实火山引擎（放到后续任务）
- 不做 B站链接下载、yt-dlp 集成
- 不做 WebSocket 进度推送
- 不做文件选择器（Electron dialog）
- 不做 PyInstaller / Windows 打包
- 不做历史记录页、批量任务

## 任务拆分

### Task 1: 新增前端 API Client

**目标**：将零散的 `fetch` 调用封装为一个统一的 `BackendClient`，集中管理 base URL、token header、HTTP 错误处理。

**需要做的**：
- 新建 `apps/desktop/src/renderer/src/api.ts`。
- 定义前端类型：
  - `BackendInfo` — backend 的端口和 token。
  - `AppConfig`、`ProviderConfig` — 配置结构（与后端 `api/config.py` 对齐）。
  - `TranscriptionTask` — 任务对象（id、source、provider、model、status、progress、message、result_text、result_path、error_message）。
  - `TranscribePayload` — 提交任务请求体。
  - `CreateTaskResponse` — 后端 `POST /api/tasks/transcribe` 的返回。
- 导出工厂函数 `createBackendClient(info, fetcher?)`，返回一个 `BackendClient` 对象，包含 `.get()`、`.post()`、`.put()` 方法，每个方法：
  - 自动拼接 `http://127.0.0.1:{port}{path}`。
  - 自动设置 `Content-Type: application/json` 和 `X-API-Token`。
  - 自动检查 HTTP 状态码，非 2xx 抛出统一错误。
- 导出轮询函数 `pollTaskUntilDone(client, taskId, options?)`：
  - 定期调用 `GET /api/tasks/{task_id}`。
  - 当状态为 `completed` 或 `failed` 时停止并返回任务对象。
  - 超时抛出"任务查询超时"错误。

**需要覆盖的测试**：
- API client 自动拼接 base URL 和添加 token header。
- API client 对非 2xx 响应抛出错误。
- 轮询在 `completed` 时停止并返回数据。
- 轮询在 `failed` 时停止并返回错误信息。

**涉及文件**：
| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/api.ts` | 新建 |
| `apps/desktop/src/renderer/src/api.test.ts` | 新建 |
| `apps/desktop/src/renderer/src/App.tsx` | 后续 task 会引用 api.ts |
| `apps/desktop/package.json` | 添加 `vitest` 依赖和 `test` 脚本 |

---

### Task 2: 修复 App 初始化流程

**目标**：修正 `App.tsx` 启动阶段的 React state 时序问题和未使用变量。

**当前已知问题**：

| 问题 | 位置 | 影响 |
|---|---|---|
| `setBackendInfo(info)` 后立即读取 `backendInfo!` | `App.tsx` `tryConnect()` 内 | React state 更新是异步的，`backendInfo` 在本次渲染周期内仍是旧值，会导致 fetch URL 端口为空 |
| `apiFetch` 已定义但未调用 | `App.tsx` | Task 1 的 API client 创建后可直接废弃此函数 |
| `wizardStep` 已声明但从未被使用 | `App.tsx` | 冗余变量 |
| `canNext` 已声明但从未被使用 | `App.tsx` | 冗余变量 |
| 向导的 `saveConfig` 仍直接操作 `fetch` | `App.tsx` | 应迁移到 Task 1 的 API client |

**需要做的**：
- `tryConnect()` 改为：
  1. 通过 IPC 拿到 `info`（局部变量）。
  2. 用 `info` 直接创建 API client 并发起 `/health` + `/api/config` 请求。
  3. 待两次请求成功后再 `setBackendInfo(info)` 和 `setConfig(cfg)`。
- 将 `apiFetch` 删除或替换为 Task 1 的 client 调用。
- 删除未使用的 `wizardStep` 和 `canNext` 声明。
- 向导 `saveConfig` 改用 Task 1 的 client。

**涉及文件**：
| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/App.tsx` | 修改 |

---

### Task 3: 更新首次启动向导保存格式

**目标**：向导保存的配置结构从 001 阶段的旧格式迁移到 002 后端的新 `AppConfigModel` 格式。

**旧格式（需废弃）**：
```text
{
  language, enabled_providers: string[], default_provider, default_model,
  is_configured, volcengine_api_key, volcengine_app_key, ...
}
```

**新格式（需改为）**：
```text
{
  language, providers: ProviderConfig[], default_provider, default_model,
  is_configured
}
```

其中 `ProviderConfig` 包含：`name`、`model`、`enabled`、`api_key`、`app_key`、`access_key`、`resource_id`。

**需要做的**：
- 向导页“引擎选择”步骤：
  - 勾选后生成 `ProviderConfig[]` 数组，而非简单的 `enabled_providers: string[]`。
- 向导页“火山引擎配置”步骤：
  - 将 API 凭证存入对应 `ProviderConfig` 的 `api_key`、`app_key` 等字段，而非顶层 `volcengine_api_key`。
- 向导完成时 `saveConfig` 发送的 payload 改为新格式。
- 移除向导中无用的 `volcengine_api_key` 等顶层字段。

**涉及文件**：
| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/App.tsx` | 修改 Wizard 组件 |

---

### Task 4: 改造 Home 主界面

**目标**：Home 从静态占位卡片变成可交互的任务表单，完成提交 → 轮询 → 展示结果的闭环。

**需要做的**：

**UI 元素**：
- source 输入区：
  - `<textarea>`，支持多行输入，placeholder 提示可输入 B站链接或本地文件路径。
- 引擎/模型选择区：
  - provider 下拉框，选项从后端配置的 `providers` 中读取（至少包含 `fake`、`whisper`、`volcengine`）。
  - model 输入或下拉框，默认值跟随 provider。
- 提交按钮：
  - 点击时调用 `POST /api/tasks/transcribe`。
  - 任务运行中 disabled，任务完成后恢复。
- 状态展示区：
  - 显示当前 task_id。
  - 实时状态（queued / transcribing / completed / failed）。
  - 进度文本。
- 结果展示区：
  - 任务完成时显示 `result_text`。
  - 显示 `result_path`。
  - 提供一个“复制文本”按钮（用 `navigator.clipboard.writeText`）。
- 错误展示区：
  - 任务失败时显示 `error_message`。
  - 后端不可达时显示“后端服务未连接”。

**状态管理**：
- 维护 taskId、taskStatus、taskResult、taskError 四个 state。
- 提交任务流程：
  1. `POST /api/tasks/transcribe` → 拿到 task_id。
  2. 启动轮询 `GET /api/tasks/{task_id}`。
  3. 轮询到 `completed` → 更新结果展示。
  4. 轮询到 `failed` → 更新错误展示。

**默认 provider**：
- 003 阶段使用 `fake` provider 做端到端验证。
- 确保后端配置中 `fake` provider 可用，或者在前端硬编码一个 fallback。

**涉及文件**：
| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/App.tsx` | 重写 Home 组件 |
| `apps/desktop/src/renderer/src/App.css` | 新增状态、结果、错误区样式 |

---

### Task 5: 样式更新

**目标**：为 Task 4 新增的 UI 区域补充样式，保持现有深色 Bilibili 粉色风格。

**需要新增的样式类别**：
- provider/model 表单行（`.task-form-row`）：横向排列 label + select/input。
- 状态 badge（`.task-status`）：
  - `queued` → 灰色。
  - `transcribing` → 粉色动画。
  - `completed` → 绿色。
  - `failed` → 红色。
- 错误提示（`.task-error`）：红色背景块。
- 结果预览框（`.task-result`）：深色背景、等宽字体、最大高度可滚动。
- 结果路径（`.task-path`）：灰色小字。
- 复制按钮（`.task-copy-btn`）：小号粉色按钮。

**不做**：
- 不引入 Tailwind 或其他 CSS 框架。
- 不做响应式布局（桌面应用固定尺寸即可）。

**涉及文件**：
| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/App.css` | 追加样式 |

---

### Task 6: 测试与验证

**目标**：确保新增代码有测试覆盖，现有测试不退化。

**需要做的测试**：

**前端测试（Vitest）**：
- API client 单元测试：
  - base URL + token header 正确追加。
  - 非 2xx 响应抛出错误。
- 轮询逻辑测试：
  - 任务 `completed` 时正常结束并返回结果。
  - 任务 `failed` 时正常结束并返回错误。
- Home 组件功能测试（可选，放在后续任务也可）：
  - 输入框绑定、provider/model 选择、按钮 disabled 状态。

**前端验证**：
- `tsc --noEmit` 通过，零类型错误。
- `electron-vite build` 构建成功。

**后端验证**：
- 8 个已有测试全部通过：
  ```bash
  cd apps/backend && PYTHONPATH="" uv run python -m pytest -q
  ```
  预期：`8 passed`

**手动验证（Windows / WSL）**：
- 启动后端（如果 WSL 中可运行）。
- 启动前端 dev 模式。
- 在 Home 页面输入一个本地音频路径或测试路径。
- 选择 provider `fake`。
- 点击开始转写。
- 观察状态从 `queued` → `transcribing` → `completed`。
- 查看 result_text 展示。
- 如果是错误路径，观察 failed 状态和 error_message。

**涉及文件**：
| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/api.test.ts` | 新建 |
| `apps/desktop/package.json` | 添加 vitest 依赖 |

---

### Task 7: 文档同步

**目标**：更新 roadmap 和本计划状态，保持文档与代码一致。

**需要更新的文档**：
- `docs/ROADMAP.md`：
  - 勾选或标注“主界面（输入链接/文件、选择引擎/模型、开始转写）”为完成。
- `specs/003-desktop-task-integration/plan.md`：
  - 状态改为“已完成”。
  - 验收标准全部勾选。

**涉及文件**：
| 文件 | 操作 |
|---|---|
| `docs/ROADMAP.md` | 修改 |
| `specs/003-desktop-task-integration/plan.md` | 修改 |

---

## 验收标准

- [ ] 前端可以成功获取 backend info 并创建 API client。
- [ ] 前端可以成功加载 `/api/config`。
- [ ] 首次启动向导保存的是新配置结构（`providers: ProviderConfig[]`），非旧格式。
- [ ] Home 页面可输入 source。
- [ ] Home 页面可选择 provider（fake / whisper / volcengine）和 model。
- [ ] 点击“开始转写”后调用 `POST /api/tasks/transcribe`。
- [ ] 前端能轮询 `GET /api/tasks/{task_id}` 直到 `completed` 或 `failed`。
- [ ] `fake` provider 任务完成后展示 `result_text` 和 `result_path`。
- [ ] 任务失败时展示 `error_message`。
- [ ] source 为空时不发请求并提示用户。
- [ ] API client 单元测试通过。
- [ ] 前端 `tsc --noEmit` 通过。
- [ ] 前端 `electron-vite build` 构建成功。
- [ ] 后端 8 个已有测试仍全部通过。
