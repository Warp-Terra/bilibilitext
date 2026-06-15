from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from enum import Enum
from threading import Lock

from b2t_adapter import build_pipeline, get_adapter_settings
from b2t.progress import ProgressReporter


class TaskStatus(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    # 旧值保留以兼容，不再由 _run_transcription 使用
    DOWNLOADING = "downloading"
    EXTRACTING = "extracting_audio"
    TRANSCRIBING = "transcribing"


@dataclass
class TranscriptionTask:
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    source: str = ""
    provider: str = ""
    model: str = ""
    status: TaskStatus = TaskStatus.QUEUED
    stage: str = ""
    progress: float = 0.0
    message: str = ""
    indeterminate: bool = False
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

    def _on_progress(self, snapshot) -> None:
        with self._lock:
            task = self._tasks.get(snapshot.task_id)
            if task is None:
                return
            task.status = snapshot.status
            task.stage = snapshot.stage
            task.message = snapshot.message
            task.progress = snapshot.percent
            task.indeterminate = snapshot.indeterminate

    def _run_transcription(self, task_id: str) -> None:
        task = self.get_task(task_id)
        if task is None:
            return

        reporter = ProgressReporter(task_id, callback=self._on_progress)

        try:
            config = self._load_config()
            provider_cfg = config.get_provider(task.provider)
            if provider_cfg is None:
                cfg_type = type("ProviderConfig", (), {
                    "name": task.provider,
                    "model": task.model,
                    "api_key": "",
                    "app_key": "",
                    "access_key": "",
                    "resource_id": "",
                })
                provider_cfg = cfg_type()

            settings = get_adapter_settings()
            pipeline = build_pipeline(provider_cfg, settings)

            result = pipeline.transcribe(task.source, progress=reporter)
            reporter.completed("completed")

            with self._lock:
                task.result_text = result.text
                task.result_path = str(result.transcript_path)
        except Exception as exc:
            reporter.failed(str(exc))
            with self._lock:
                task.error_message = str(exc)

    def _load_config(self):
        from api.config import _load_config
        return _load_config()
