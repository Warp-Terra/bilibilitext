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
                "stage": t.stage,
                "progress": t.progress,
                "message": t.message,
                "indeterminate": t.indeterminate,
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
        "stage": task.stage,
        "progress": task.progress,
        "message": task.message,
        "indeterminate": task.indeterminate,
        "result_text": task.result_text,
        "result_path": task.result_path,
        "error_message": task.error_message,
    }
