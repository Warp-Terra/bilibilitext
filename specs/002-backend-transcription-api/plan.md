# 002-backend-transcription-api — 后端转写任务 API

> **状态**：已完成
> **目标**：在后端接入上游 B2TPipeline，提供提交转写任务、查询状态和结果的标准 API。
> **前提**：001-project-bootstrap 已完成（后端 /health、/api/config、b2t_adapter 可用）。

## 任务目标

1. 用强类型模型替代裸 dict 存储配置
2. 提供 `POST /api/tasks/transcribe` 提交转写任务
3. 提供 `GET /api/tasks/{task_id}` 查询单任务
4. 提供 `GET /api/tasks` 查询任务列表
5. 任务在后端子线程中执行，不阻塞请求
6. 使用 fake downloader/transcriber 做可测试验证

## 不做

- 不做 WebSocket 进度推送（放到 003）
- 不做前端对接（放到 004）
- 不做真实 Whisper/火山引擎下载和运行（放到 005）
- 不做 B站链接下载（需要 yt-dlp，放到 005）
- 不做批量任务

## 任务拆分

### Task 1: 配置模型定义

**Files:**
- Create: `apps/backend/api/config.py`（重写）
- Modify: `apps/backend/api/config.py:1-66`
- Test: `apps/backend/tests/test_config.py`（更新）

- [ ] **Step 1: 定义配置数据模型**

用强类型替代裸 dict：

```python
# apps/backend/api/config.py
from __future__ import annotations

import json
from dataclasses import dataclass, field, asdict

from fastapi import APIRouter

from settings import get_data_dir

router = APIRouter()


@dataclass
class ProviderConfig:
    name: str = ""
    model: str = "small"
    api_key: str = ""
    app_key: str = ""
    access_key: str = ""
    resource_id: str = ""
    enabled: bool = False


@dataclass
class AppConfigModel:
    language: str = "zh-CN"
    default_provider: str = ""
    default_model: str = "small"
    data_dir: str = ""
    is_configured: bool = False
    providers: list[ProviderConfig] = field(default_factory=list)

    def to_dict(self) -> dict:
        d = asdict(self)
        d["providers"] = [
            {"name": p["name"], "model": p["model"], "enabled": p["enabled"]}
            | ({k: p[k] for k in ("api_key", "app_key", "access_key", "resource_id")} if p.get("api_key") else {})
            for p in d["providers"]
        ]
        return d

    @classmethod
    def from_dict(cls, data: dict) -> "AppConfigModel":
        providers_raw = data.pop("providers", [])
        providers = []
        for p in providers_raw:
            providers.append(ProviderConfig(
                name=p.get("name") or p.get("provider_name", ""),
                model=p.get("model", "small"),
                api_key=p.get("api_key", ""),
                app_key=p.get("app_key", ""),
                access_key=p.get("access_key", ""),
                resource_id=p.get("resource_id", ""),
                enabled=True,
            ))
        return cls(**data, providers=providers)

    def get_provider(self, name: str) -> ProviderConfig | None:
        for p in self.providers:
            if p.name == name:
                return p
        return None
```

- [ ] **Step 2: 更新 API 端点使用新模型**

```python
# 接上面的 api/config.py
def _load_config() -> AppConfigModel:
    config_path = get_data_dir() / "config.json"
    defaults = {
        "language": "zh-CN",
        "default_provider": "",
        "default_model": "small",
        "data_dir": str(get_data_dir()),
        "is_configured": False,
        "providers": [],
    }
    if config_path.exists():
        try:
            with open(config_path, "r", encoding="utf-8") as f:
                saved = json.load(f)
            defaults.update(saved)
            defaults["is_configured"] = True
        except (json.JSONDecodeError, IOError):
            pass
    return AppConfigModel.from_dict(defaults)


def _save_config(config: AppConfigModel) -> None:
    data_dir = get_data_dir()
    data_dir.mkdir(parents=True, exist_ok=True)
    config.data_dir = str(data_dir)
    config_path = data_dir / "config.json"
    with open(config_path, "w", encoding="utf-8") as f:
        json.dump(config.to_dict(), f, ensure_ascii=False, indent=2)


@router.get("/config")
async def get_config() -> dict:
    return _load_config().to_dict()


@router.put("/config")
async def update_config(payload: dict) -> dict:
    existing = _load_config()
    if "language" in payload:
        existing.language = payload["language"]
    if "default_provider" in payload:
        existing.default_provider = payload["default_provider"]
    if "default_model" in payload:
        existing.default_model = payload["default_model"]
    if "is_configured" in payload:
        existing.is_configured = payload["is_configured"]

    providers_raw = payload.get("providers")
    if providers_raw is not None:
        existing.providers = []
        for p in providers_raw:
            existing.providers.append(ProviderConfig(
                name=p.get("name", ""),
                model=p.get("model", "small"),
                api_key=p.get("api_key", ""),
                app_key=p.get("app_key", ""),
                access_key=p.get("access_key", ""),
                resource_id=p.get("resource_id", ""),
                enabled=True,
            ))

    _save_config(existing)
    return existing.to_dict()


@router.get("/config/provider/{name}")
async def get_provider_config(name: str) -> dict:
    config = _load_config()
    provider = config.get_provider(name)
    if provider is None:
        return {"name": name, "enabled": False, "model": "small"}
    return asdict(provider)
```

- [ ] **Step 3: 编写更新后的配置测试**

```python
# tests/test_config.py
import json

from fastapi.testclient import TestClient

from main import create_app


def test_load_defaults(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))
    app = create_app()
    client = TestClient(app)
    resp = client.get("/api/config")
    assert resp.status_code == 200
    data = resp.json()
    assert data["language"] == "zh-CN"
    assert data["is_configured"] is False
    assert data["providers"] == []


def test_save_and_load_config(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))
    app = create_app()
    client = TestClient(app)
    payload = {
        "language": "en-US",
        "default_provider": "whisper",
        "default_model": "medium",
        "is_configured": True,
        "providers": [
            {"name": "whisper", "model": "medium"},
            {"name": "volcengine", "model": "flash", "api_key": "sk-xxx", "app_key": "app-xxx"},
        ],
    }
    resp = client.put("/api/config", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["language"] == "en-US"
    assert len(data["providers"]) == 2

    resp2 = client.get("/api/config")
    assert resp2.json()["providers"][1]["api_key"] == "sk-xxx"
```

- [ ] **Step 4: 运行测试**

```bash
cd apps/backend && PYTHONPATH="" uv run python -m pytest tests/test_config.py -v
```
Expected: 2 tests pass

- [ ] **Step 5: 提交**

```bash
git add apps/backend/api/config.py apps/backend/tests/test_config.py
git commit -m "refactor: 用强类型配置模型替代裸 dict"
```

---

### Task 2: Fake Pipeline 测试工具

**Files:**
- Create: `apps/backend/tests/fakes.py`

- [ ] **Step 1: 创建 fake downloader**

```python
# tests/fakes.py
"""测试用 fake 组件，替代真实下载和转写。"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from b2t.downloaders.base import Downloader
from b2t.models import DownloadResult, SourceRef
from b2t.progress import ProgressReporter
from b2t.transcribers.base import Transcriber
from b2t.config import Settings


class FakeDownloader(Downloader):
    name = "fake"

    def download(self, source: SourceRef, settings: Settings, *, progress=None) -> DownloadResult:
        if progress:
            progress.running("downloading", message="fake_download", stage_progress=0.5)
            progress.running("downloading", message="fake_download", stage_progress=1.0)
        return DownloadResult(
            source=source,
            video_path=Path("/tmp/fake_video.mp4"),
            title=f"fake: {source.display_name}",
            webpage_url=source.raw_input,
            metadata={"title": source.display_name},
        )


class FakeTranscriber(Transcriber):
    name = "fake"
    model_name = "fake"

    def transcribe(
        self, 
        audio_path: Path, 
        *, 
        prompt: str | None = None, 
        progress: ProgressReporter | None = None
    ) -> dict[str, Any]:
        if progress:
            progress.running("transcribing", message="fake_transcribe", stage_progress=0.5)
            progress.running("transcribing", message="fake_transcribe", stage_progress=1.0)
        return {
            "text": f"[transcribed from {audio_path.name}]",
            "segments": [],
            "language": "zh",
            "device": "cpu",
            "model": "fake",
        }
```

- [ ] **Step 2: 验证 fake 组件可被 pipeline 使用**

```python
# 追加到 tests/fakes.py
from b2t.pipeline import B2TPipeline


def build_fake_pipeline(settings: Settings) -> B2TPipeline:
    return B2TPipeline(
        settings=settings,
        downloader=FakeDownloader(),
        transcriber=FakeTranscriber(),
    )
```

- [ ] **Step 3: 提交**

```bash
git add apps/backend/tests/fakes.py
git commit -m "test: 添加 fake downloader/transcriber 测试工具"
```

---

### Task 3: 转写服务

**Files:**
- Create: `apps/backend/services/transcription.py`
- Modify: `apps/backend/b2t_adapter.py`

- [ ] **Step 1: 更新 b2t_adapter**

```python
# 在 b2t_adapter.py 中替换 build_pipeline 函数
def build_pipeline(provider_cfg, settings):
    """根据 ProviderConfig 构建 B2TPipeline。"""
    from b2t.downloaders import YtDlpDownloader
    from b2t.pipeline import B2TPipeline

    if provider_cfg.name == "whisper":
        from b2t.transcribers.whisper_local import LocalWhisperTranscriber
        transcriber = LocalWhisperTranscriber(model=provider_cfg.model)
    elif provider_cfg.name == "volcengine":
        from b2t.transcribers.volcengine import VolcengineFlashTranscriber
        transcriber = VolcengineFlashTranscriber(
            api_key=provider_cfg.api_key,
            app_key=provider_cfg.app_key,
            access_key=provider_cfg.access_key,
            resource_id=provider_cfg.resource_id,
            model_name=provider_cfg.model,
        )
    elif provider_cfg.name == "fake":
        from tests.fakes import FakeTranscriber, FakeDownloader
        return B2TPipeline(
            settings=settings,
            downloader=FakeDownloader(),
            transcriber=FakeTranscriber(),
        )
    else:
        raise ValueError(f"不支持的引擎: {provider_cfg.name}")

    return B2TPipeline(
        settings=settings,
        downloader=YtDlpDownloader(),
        transcriber=transcriber,
    )
```

- [ ] **Step 2: 创建转写服务**

```python
# apps/backend/services/transcription.py
from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from enum import Enum
from threading import Lock
from typing import Callable

from b2t.config import Settings

from b2t_adapter import build_pipeline, get_adapter_settings
from api.config import AppConfigModel


class TaskStatus(str, Enum):
    QUEUED = "queued"
    DOWNLOADING = "downloading"
    EXTRACTING = "extracting_audio"
    TRANSCRIBING = "transcribing"
    COMPLETED = "completed"
    FAILED = "failed"


@dataclass
class TranscriptionTask:
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    source: str = ""
    provider: str = ""
    model: str = ""
    status: TaskStatus = TaskStatus.QUEUED
    progress: float = 0.0
    message: str = ""
    result_text: str = ""
    result_path: str = ""
    error_message: str = ""


class TranscriptionService:
    def __init__(self) -> None:
        self._executor = ThreadPoolExecutor(max_workers=2)
        self._tasks: dict[str, TranscriptionTask] = {}
        self._lock = Lock()

    def submit(self, source: str, provider: str, model: str = "small") -> TranscriptionTask:
        task = TranscriptionTask(source=source, provider=provider, model=model)
        with self._lock:
            self._tasks[task.id] = task
        self._executor.submit(self._run_transcription, task.id)
        return task

    def get_task(self, task_id: str) -> TranscriptionTask | None:
        with self._lock:
            return self._tasks.get(task_id)

    def list_tasks(self) -> list[TranscriptionTask]:
        with self._lock:
            return list(self._tasks.values())

    def _run_transcription(self, task_id: str) -> None:
        task = self.get_task(task_id)
        if task is None:
            return

        try:
            config = self._load_config()
            provider_cfg = config.get_provider(task.provider)
            if provider_cfg is None:
                provider_cfg = type("ProviderConfig", (), {
                    "name": task.provider,
                    "model": task.model,
                    "api_key": "",
                    "app_key": "",
                    "access_key": "",
                    "resource_id": "",
                })

            settings = get_adapter_settings()
            pipeline = build_pipeline(provider_cfg, settings)

            task.status = TaskStatus.TRANSCRIBING
            task.message = "transcribing"
            result = pipeline.transcribe(task.source)

            task.status = TaskStatus.COMPLETED
            task.progress = 1.0
            task.result_text = result.text
            task.result_path = str(result.transcript_path)
            task.message = "completed"
        except Exception as exc:
            task.status = TaskStatus.FAILED
            task.error_message = str(exc)
            task.message = "failed"

    def _load_config(self) -> AppConfigModel:
        from api.config import _load_config
        return _load_config()
```

- [ ] **Step 3: 提交**

```bash
git add apps/backend/services/transcription.py apps/backend/b2t_adapter.py
git commit -m "feat: 添加转写服务，支持异步任务执行"
```

---

### Task 4: 任务 API 端点

**Files:**
- Create: `apps/backend/api/tasks.py`
- Modify: `apps/backend/main.py`（注册 router）

- [ ] **Step 1: 创建任务 API**

```python
# apps/backend/api/tasks.py
from dataclasses import asdict

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from services.transcription import TranscriptionService


class TranscribeRequest(BaseModel):
    source: str
    provider: str = "whisper"
    model: str = "small"


router = APIRouter()

_service = TranscriptionService()


@router.post("/tasks/transcribe")
async def create_transcription_task(payload: TranscribeRequest) -> dict:
    if not payload.source.strip():
        raise HTTPException(status_code=400, detail="source 不能为空")
    task = _service.submit(payload.source, payload.provider, payload.model)
    return {
        "task_id": task.id,
        "status": task.status,
    }


@router.get("/tasks")
async def list_tasks() -> dict:
    tasks = _service.list_tasks()
    return {
        "items": [
            {
                "id": t.id,
                "source": t.source,
                "provider": t.provider,
                "model": t.model,
                "status": t.status,
                "progress": t.progress,
                "message": t.message,
                "error_message": t.error_message,
            }
            for t in tasks
        ]
    }


@router.get("/tasks/{task_id}")
async def get_task(task_id: str) -> dict:
    task = _service.get_task(task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    return {
        "id": task.id,
        "source": task.source,
        "provider": task.provider,
        "model": task.model,
        "status": task.status,
        "progress": task.progress,
        "message": task.message,
        "result_text": task.result_text,
        "result_path": task.result_path,
        "error_message": task.error_message,
    }
```

- [ ] **Step 2: 注册 router 到 main.py**

在 `apps/backend/main.py` 的 `create_app()` 中加一行：

```python
from api.tasks import router as tasks_router
# 在 create_app() 内部添加：
app.include_router(tasks_router, prefix="/api")
```

- [ ] **Step 3: 提交**

```bash
git add apps/backend/api/tasks.py apps/backend/main.py
git commit -m "feat: 添加 /api/tasks 端点"
```

---

### Task 5: 任务 API 测试

**Files:**
- Create: `apps/backend/tests/test_tasks.py`

- [ ] **Step 1: 编写任务 API 测试**

```python
# tests/test_tasks.py
import time

from fastapi.testclient import TestClient

from main import create_app


def test_submit_and_poll_local_file(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    app = create_app()
    client = TestClient(app)

    resp = client.post("/api/tasks/transcribe", json={
        "source": "/tmp/fake_audio.wav",
        "provider": "fake",
        "model": "fake",
    })
    assert resp.status_code == 200
    data = resp.json()
    task_id = data["task_id"]
    assert data["status"] == "queued"

    for _ in range(30):
        resp2 = client.get(f"/api/tasks/{task_id}")
        status = resp2.json()["status"]
        if status in ("completed", "failed"):
            break
        time.sleep(0.1)

    final = client.get(f"/api/tasks/{task_id}").json()
    assert final["status"] == "completed"
    assert len(final["result_text"]) > 0


def test_list_tasks(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    app = create_app()
    client = TestClient(app)

    client.post("/api/tasks/transcribe", json={
        "source": "/tmp/test1.wav",
        "provider": "fake",
    })
    client.post("/api/tasks/transcribe", json={
        "source": "/tmp/test2.wav",
        "provider": "fake",
    })

    resp = client.get("/api/tasks")
    items = resp.json()["items"]
    assert len(items) >= 2


def test_get_nonexistent_task_returns_404(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    app = create_app()
    client = TestClient(app)

    resp = client.get("/api/tasks/nonexistent")
    assert resp.status_code == 404


def test_empty_source_returns_400(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    app = create_app()
    client = TestClient(app)

    resp = client.post("/api/tasks/transcribe", json={
        "source": "   ",
        "provider": "fake",
    })
    assert resp.status_code == 400
```

- [ ] **Step 2: 运行测试**

```bash
cd apps/backend && PYTHONPATH="" uv run python -m pytest tests/test_tasks.py -v
```
Expected: 4 tests pass

- [ ] **Step 3: 运行全部测试**

```bash
cd apps/backend && PYTHONPATH="" uv run python -m pytest -v
```
Expected: 8 tests pass（4 个 config 测试 + 4 个 tasks 测试）

- [ ] **Step 4: 提交**

```bash
git add apps/backend/tests/test_tasks.py
git commit -m "test: 添加任务 API 测试"
```

---

## 验收标准

- [x] 配置模型从裸 dict 迁移到 `AppConfigModel`
- [x] `POST /api/tasks/transcribe` 接受 source/provider/model 并返回 task_id
- [x] `GET /api/tasks/{task_id}` 返回任务详情（status、progress、result_text）
- [x] `GET /api/tasks` 返回任务列表
- [x] 任务在后端子线程执行，API 请求不阻塞
- [x] fake pipeline 模式下，所有 task 测试通过
- [x] 测试总数 ≥ 8，全部通过
- [ ] 测试总数 ≥ 8，全部通过
