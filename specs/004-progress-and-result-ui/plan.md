# 004-progress-and-result-ui — 任务进度与结果体验增强

> **状态**：计划阶段
> **目标**：接入上游 `ProgressReporter` 实现实时进度推送，改造前端从"只等最终结果"变成"每次轮询都更新 UI"，补全进度条、阶段 timeline、结果预览增强。
> **前提**：003-desktop-task-integration 已完成（前端 API client + Home 交互闭环可用，11 前端测试 + 8 后端测试通过）。

## 任务目标

1. 后端 `TranscriptionService` 接入上游 B2TPipeline 的 `ProgressReporter`，将阶段、进度写入任务对象。
2. 扩展 `GET /api/tasks/{task_id}` 返回 `stage`、`indeterminate` 和更准确的 `progress`。
3. 前端轮询逻辑改为每次轮询都更新 UI，而非只等最终状态。
4. Home 增加进度条、阶段文案映射、阶段 timeline。
5. 结果预览增强：复制反馈、失败原因展示、文件路径可读性。
6. 同步长期文档（ARCHITECTURE、DEVELOPMENT、ROADMAP）。

## 当前前提

| 组件 | 状态 |
|---|---|
| 上游 `b2t.progress.ProgressReporter` | 已存在，区分 `status`/`stage`/`percent`/`message` |
| 后端 `TranscriptionService._run_transcription` | 当前不传 progress，阶段信息未记录 |
| 后端 `GET /api/tasks/{task_id}` | 返回 `status`/`progress`/`message`，缺少 `stage`/`indeterminate` |
| 前端 `pollTaskUntilDone` | 只在没有结束时轮询，结束后返回最终 task |
| 前端 Home | 只有最终结果/错误展示，无进度条/阶段更新 |
| 003 全部测试 | 11 前端 + 8 后端，全部通过 |

## 不做

- 不接真实 Whisper（仍用 fake 验证进度模型）
- 不接真实火山引擎
- 不做 B站链接下载、yt-dlp 集成
- 不做 WebSocket 进度推送（当前轮询 + 进度 UI 先行）
- 不做文件选择器（Electron dialog）
- 不做 PyInstaller / Windows 打包
- 不做历史记录页、批量任务
- 不引入 React Testing Library / jsdom 等组件测试依赖
- 不引入进度动画库（纯 CSS）
- 不将 `fake` provider 从 `tests.fakes` 迁移到运行时模块

## 关键设计决策

### 后端进度模型对齐上游

上游 `ProgressReporter` 的模型：

| 字段 | 含义 | 值示例 |
|---|---|---|
| `status` | 宏观状态 | `queued` / `running` / `completed` / `failed` |
| `stage` | 当前阶段 | `preparing` / `downloading` / `extracting_audio` / `transcribing` / `writing_outputs` / `indexing` |
| `percent` | 全局进度 | 0.0 ~ 1.0 |
| `message` | 阶段描述 | `transcribing` / `download_finished` |
| `indeterminate` | 无法确定进度 | true / false |

当前后端 `TranscriptionTask` 的 `status` 字段直接枚举了 `queued/downloading/extracting_audio/transcribing/completed/failed`，混淆了上游的 `status` 和 `stage`。

**004 改造方向**：
- `TranscriptionTask` 新增 `stage` 字段（如 `preparing`、`transcribing` 等）。
- `TranscriptionTask.status` 简化为 `queued` / `running` / `completed` / `failed`，对齐上游 `TaskStatus`。
- `TranscriptionTask` 新增 `indeterminate` 字段。
- `TranscriptionTask.progress` 由 `ProgressReporter.percent` 驱动（0.0~1.0），而非当前手动设置的 0.0/1.0。
- `TranscriptionTask.message` 由 `ProgressReporter.message` 驱动。

### 前端阶段文案映射

`/api/tasks/{task_id}` 返回的 `stage` 是英文标识符。前端需要一套中文映射表展示给用户：

```text
queued → 排队中
preparing → 准备中
downloading → 下载中
extracting_audio → 提取音频
transcribing → 识别语音
writing_outputs → 保存结果
indexing → 更新索引
completed → 已完成
failed → 失败
```

### 前端轮询改为每轮更新 UI

当前 `pollTaskUntilDone` 只在整个 task 结束后返回最终对象。004 改为：

1. 新增 `pollTaskWithUpdates(client, taskId, onUpdate, options?)`：
   - 每次轮询拿到 task 后调用 `onUpdate(task)`，让 UI 实时更新。
   - `completed` / `failed` 时停止轮询。
   - 超时或网络错误时通过 `onUpdate` 传递错误信息。

2. `pollTaskUntilDone` 保留但标记 `@deprecated`，内部用新函数实现。

### 进度条实现

不引入第三方进度条库。使用纯 CSS + React：
- `.task-progress-bar`：外表容器，灰色背景。
- `.task-progress-fill`：内部填充，粉色，宽度由 `progress * 100%` 控制。
- indeterminate 模式：不设固定宽度，使用 CSS animation 来回扫动。

---

## 任务拆分

### Task 0: 文档同步与小清理

**目标**：把 003 遗留的文档缺口和代码小问题在 004 开始时清零。

**需要做的**：

**文档更新**：

- `docs/ARCHITECTURE.md`：
  - 在"进程通信 > React Renderer → Python Backend"中补充：前端通过 `api.ts` 的 `BackendClient` 封装 HTTP 调用。
  - 把"通过 fetch/WebSocket 调用 Backend API"改为"通过 `BackendClient`（REST + polling）调用；WebSocket 延后"。
  - 数据流中 `Python TaskService` 改为 `Python TranscriptionService`。

- `docs/DEVELOPMENT.md`：
  - 在前端开发命令中增加 `pnpm run test`（Vitest 单元测试）。
  - 把 `pnpm run start` 改为当前实际存在的命令（`pnpm run dev`、`pnpm run build`）。
  - 测试策略表中：React 组件测试位置从 `src/__tests__/` 改为 `src/renderer/src/`（API client 单测实际位置）；标注"组件测试待引入 React Testing Library 后实现"。

**代码清理**：

- `apps/desktop/src/renderer/src/App.tsx`：
  - 删除 Wizard 组件中未使用的 `canNext` 常量。
  - 删除 `WizardProps` 中未使用的 `backendInfo` prop。
  - 修正 `App()` 中传给 Wizard 的 `backendInfo` prop（Wizard 已不再使用，从 JSX 中移除）。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `docs/ARCHITECTURE.md` | 修改 |
| `docs/DEVELOPMENT.md` | 修改 |
| `apps/desktop/src/renderer/src/App.tsx` | 修改（小清理） |

---

### Task 1: 后端接入上游 ProgressReporter

**目标**：`TranscriptionService._run_transcription` 不再手动设置 status/progress，改为通过 `ProgressReporter` 回调驱动。

**需要做的**：

- **扩展 `TranscriptionTask` 数据类**（`apps/backend/services/transcription.py`）：
  - `status` 默认值改为 `TaskStatus.QUEUED`（保留）。
  - 新增 `stage: str = ""`。
  - 新增 `indeterminate: bool = False`。
  - `status` 的枚举类型保持不变，但实际使用简化为 4 个值。

- **`_run_transcription` 改造**：
  - 创建 `ProgressReporter(task_id, callback=self._on_progress)`。
  - 将 reporter 传给 `pipeline.transcribe(source, progress=reporter)`。
  - `_on_progress(snapshot)` 回调中：将 `snapshot.status`、`snapshot.stage`、`snapshot.message`、`snapshot.percent`、`snapshot.indeterminate` 映射到 `TranscriptionTask` 对应字段。

- **状态映射逻辑**：
  ```python
  def _on_progress(self, snapshot):
      task = self.get_task(snapshot.task_id)
      if task is None:
          return
      task.status = snapshot.status  # "queued" / "running" / "completed" / "failed"
      task.stage = snapshot.stage    # 当前阶段
      task.message = snapshot.message
      task.progress = snapshot.percent
      task.indeterminate = snapshot.indeterminate
  ```

- **适配 fake provider**：
  - 验证 FakeDownloader/FakeTranscriber 的进度回调参数能正确生成 ProgressSnapshot，确保 `_on_progress` 被多次调用（queued → running → completed）。

**后端测试新增**：
- 验证任务提交后 `_on_progress` 被调用，`stage`/`progress`/`message` 被更新。
- 验证异常路径下 status 变为 `failed`，error_message 正确。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/backend/services/transcription.py` | 修改 |
| `apps/backend/tests/test_tasks.py` | 新增测试用例 |

---

### Task 2: 扩展任务 API 返回字段

**目标**：`GET /api/tasks/{task_id}` 返回新增的 `stage`、`indeterminate` 字段。

**需要做的**：

- `apps/backend/api/tasks.py` 中 `get_task` 端点：
  - 返回 JSON 新增 `stage: t.stage`。
  - 返回 JSON 新增 `indeterminate: t.indeterminate`。
  - `status` 值含义变化（现在是 `queued/running/completed/failed`），不影响前端现有判断逻辑。

- `GET /api/tasks` 列表端点同步新增 `stage`、`indeterminate` 字段。

- 更新后端测试断言，验证新字段出现在响应中。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/backend/api/tasks.py` | 修改 |
| `apps/backend/tests/test_tasks.py` | 修改现有测试断言 |

---

### Task 3: 更新前端类型和 API 测试

**目标**：`TranscriptionTask` 类型对齐后端新模型，API 测试覆盖新字段。

**需要做的**：

- `apps/desktop/src/renderer/src/api.ts`：
  - `TranscriptionTask` 接口新增 `stage: string`。
  - `TranscriptionTask` 接口新增 `indeterminate: boolean`。

- 新增轮询函数 `pollTaskWithUpdates(client, taskId, onUpdate, options?)`：
  - 每次请求成功后调用 `onUpdate(task)`。
  - `completed` 或 `failed` 时停止轮询。
  - 超时/网络错误时抛出异常（由调用方 catch 处理）。
  - 签名：
    ```typescript
    async function pollTaskWithUpdates(
      client: BackendClient,
      taskId: string,
      onUpdate: (task: TranscriptionTask) => void,
      options?: PollOptions,
    ): Promise<TranscriptionTask>
    ```

- 标记 `pollTaskUntilDone` 为 deprecated，内部调用 `pollTaskWithUpdates`。

- `apps/desktop/src/renderer/src/api.test.ts`：
  - 新增测试：`pollTaskWithUpdates` 在每次轮询时调用 `onUpdate`。
  - 新增测试：`pollTaskWithUpdates` 在 queued → running → completed 流转中 `onUpdate` 被调用多次。
  - 验证返回的 task 包含 `stage` 和 `indeterminate`。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/api.ts` | 修改 |
| `apps/desktop/src/renderer/src/api.test.ts` | 新增测试 |

---

### Task 4: 改造前端轮询逻辑

**目标**：Home 组件不再使用 `pollTaskUntilDone`，改用 `pollTaskWithUpdates`，每次轮询更新 UI。

**需要做的**：

- `apps/desktop/src/renderer/src/App.tsx` Home 组件：
  - `handleSubmit` 中将 `pollTaskUntilDone` 替换为 `pollTaskWithUpdates`。
  - `onUpdate` 回调直接 `setTask(result)`，让 React 重渲染显示最新进度。
  - 保留现有的 try/catch 错误处理。

- 从 `api.ts` 导入 `pollTaskWithUpdates`（移除 `pollTaskUntilDone` 导入）。

- 验证：fake provider 任务提交后，UI 应展示 `stage` 和 `progress` 的多次更新。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/App.tsx` | 修改 Home |

---

### Task 5: Home 增加进度条和阶段文案

**目标**：Home 展示实时进度条、当前阶段 label、阶段 timeline。

**需要做的**：

**进度条组件**（在 Home 内联实现，不拆分文件）：

```tsx
{task && task.status === 'running' && (
  <div className="task-progress-bar">
    <div
      className={`task-progress-fill ${task.indeterminate ? 'task-progress-fill--indeterminate' : ''}`}
      style={{ width: task.indeterminate ? undefined : `${(task.progress * 100).toFixed(0)}%` }}
    />
  </div>
)}
```

**阶段文案**：

```typescript
const stageLabel: Record<string, string> = {
  queued: '排队中',
  preparing: '准备中',
  downloading: '下载中',
  extracting_audio: '提取音频',
  transcribing: '识别语音',
  writing_outputs: '保存结果',
  indexing: '更新索引',
  completed: '已完成',
  failed: '失败',
}
```

**状态区域增强**：

- 保留 `.task-status` badge 显示整体 status（`queued`/`running`/`completed`/`failed`）。
- 在 badge 下方新增 `.task-stage` 显示当前 `stageLabel[task.stage]`。
- 保持 `.status-badge` 粉色动画用于 `running` 状态。

**阶段 Timeline**（可选，如果进度模型有多个阶段时展示）：

- 不做完整 timeline（004 阶段只有 fake provider，阶段切换太快，timeline 效果不明显）。
- Timeline 留给后续有下载/提取/转写真实耗时阶段时再做。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/App.tsx` | 修改 Home |
| `apps/desktop/src/renderer/src/App.css` | 新增进度条样式 |

---

### Task 6: 结果预览增强

**目标**：完善任务完成后的结果展示区域。

**需要做的**：

- **复制按钮反馈**：
  - 复制成功后按钮文字短暂变为"已复制"（2 秒后恢复）。
  - 复制失败时静默忽略（已在 try/catch 中）。

- **失败原因展示**：
  - 当 `task.status === 'failed'` 时，错误信息区显示 `task.error_message`（已有）。
  - 补充样式区分：`.task-error` 已有红色背景，确保长文本可读。

- **结果路径优化**：
  - 当前 `.task-path` 展示完整路径。对于 fake provider 的 `/tmp/fake_video.mp4` 等临时路径，保持原样展示。
  - 不加路径截断（将来真实任务会用本地 data 目录路径）。

- **结果文本空值处理**：
  - 如果 `task.result_text` 为空字符串，显示"转写结果为空"提示，不显示复制按钮。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/desktop/src/renderer/src/App.tsx` | 修改 Home |
| `apps/desktop/src/renderer/src/App.css` | 补充样式 |

---

### Task 7: 测试与验证

**目标**：确保新增代码有测试覆盖，现有测试不退化。

**测试范围**：

**后端测试 — 必做**：
- `_on_progress` 回调正确更新 `TranscriptionTask` 的 `stage`/`progress`/`message`。
- `GET /api/tasks/{task_id}` 返回 `stage` 和 `indeterminate` 字段。
- 异常场景下 status 变为 `failed`，`error_message` 正确。

**前端测试 — 必做**：
- `pollTaskWithUpdates` 在每次轮询时调用 `onUpdate`。
- `pollTaskWithUpdates` 在 `completed` / `failed` 时停止。
- 返回的 task 对象包含 `stage` 和 `indeterminate`。

**前端测试 — 不做**：
- 不引入 React Testing Library。进度条渲染、复制按钮交互等 UI 测试留给 006 或之后。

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
- 前端测试：≥13 个（原有 11 + 新增 ≥2）
- 后端测试：≥10 个（原有 8 + 新增 ≥2）
- `tsc --noEmit` 零错误
- `electron-vite build` 成功

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `apps/backend/tests/test_tasks.py` | 新增测试 |
| `apps/desktop/src/renderer/src/api.test.ts` | 新增测试 |

---

### Task 8: 文档同步

**目标**：更新 roadmap 和本计划状态。

**需要更新的文档**：
- `docs/ROADMAP.md`：
  - 勾选"任务进度页（下载、音频提取、转写、保存进度）"为完成。
  - 勾选"结果预览页"为完成或部分完成（结果展示已在 Home 中实现，独立"结果预览页"可后续扩展）。
- `specs/004-progress-and-result-ui/plan.md`：
  - 状态改为"已完成"。
  - 验收标准全部勾选。

**涉及文件**：

| 文件 | 操作 |
|---|---|
| `docs/ROADMAP.md` | 修改 |
| `specs/004-progress-and-result-ui/plan.md` | 修改 |

---

## 验收标准

- [ ] 后端 `TranscriptionTask` 包含 `stage`、`indeterminate` 字段。
- [ ] 后端 `_run_transcription` 通过 `ProgressReporter` 回调驱动任务状态更新。
- [ ] `GET /api/tasks/{task_id}` 响应包含 `stage` 和 `indeterminate`。
- [ ] 前端 `TranscriptionTask` 类型对齐后端新模型。
- [ ] 前端 `pollTaskWithUpdates` 每次轮询都调用 `onUpdate`。
- [ ] Home 使用 `pollTaskWithUpdates`，任务运行时进度实时更新。
- [ ] Home 显示进度条（`progress` 驱动宽度 + indeterminate 动画）。
- [ ] Home 显示当前阶段中文文案（`stageLabel`）。
- [ ] Home 显示运行状态 badge（queued / running / completed / failed）。
- [ ] 复制按钮点击后有"已复制"反馈。
- [ ] 任务失败时正确展示 `error_message`。
- [ ] 结果文本为空时显示提示。
- [ ] 前端测试 ≥13 个全部通过。
- [ ] 后端测试 ≥10 个全部通过。
- [ ] 前端 `tsc --noEmit` 通过。
- [ ] 前端 `electron-vite build` 构建成功。
- [ ] `docs/ARCHITECTURE.md` 反映当前实际架构。
- [ ] `docs/DEVELOPMENT.md` 包含前端测试命令。
- [ ] `docs/ROADMAP.md` 进度页和结果预览页标记完成。

---

## 后续任务预览（005+）

| 任务 | 说明 |
|---|---|
| 005-real-pipeline-integration | 接入真实 Whisper + 火山引擎 + B站下载，fake 只保留为测试用 |
| 006-windows-portable-packaging | PyInstaller + electron-builder + GitHub Actions |
| 007-settings-page | 设置页：引擎配置、API Key 管理、代理、cookie |
| 008-history-and-batch | 历史记录页、批量输入支持 |
