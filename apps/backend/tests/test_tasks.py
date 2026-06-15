import importlib.util
import os
import subprocess
import time

import pytest
from fastapi.testclient import TestClient

from main import create_app

whisper_installed = importlib.util.find_spec("whisper") is not None
run_whisper = os.getenv("B2T_RUN_WHISPER_TESTS") == "1" and whisper_installed
need_whisper = pytest.mark.skipif(not run_whisper, reason="B2T_RUN_WHISPER_TESTS not set or whisper not installed")


def test_submit_and_poll_local_file(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    # create a real temp audio file
    audio_file = tmp_path / "fake_audio.wav"
    audio_file.write_bytes(b"\x00" * 100)

    app = create_app()
    client = TestClient(app)

    resp = client.post("/api/tasks/transcribe", json={
        "source": str(audio_file),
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


def test_task_response_contains_stage_and_indeterminate(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    audio_file = tmp_path / "fake_audio.wav"
    audio_file.write_bytes(b"\x00" * 100)

    app = create_app()
    client = TestClient(app)

    resp = client.post("/api/tasks/transcribe", json={
        "source": str(audio_file),
        "provider": "fake",
        "model": "fake",
    })
    task_id = resp.json()["task_id"]

    for _ in range(30):
        resp2 = client.get(f"/api/tasks/{task_id}")
        data = resp2.json()
        if data["status"] in ("completed", "failed"):
            break
        time.sleep(0.1)

    final = client.get(f"/api/tasks/{task_id}").json()
    assert "stage" in final
    assert "indeterminate" in final
    assert isinstance(final["indeterminate"], bool)


def test_task_has_stage_during_execution(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    audio_file = tmp_path / "fake_audio.wav"
    audio_file.write_bytes(b"\x00" * 100)

    app = create_app()
    client = TestClient(app)

    resp = client.post("/api/tasks/transcribe", json={
        "source": str(audio_file),
        "provider": "fake",
        "model": "fake",
    })
    task_id = resp.json()["task_id"]

    # poll and capture intermediate stages
    stages_seen = set()
    for _ in range(30):
        data = client.get(f"/api/tasks/{task_id}").json()
        stage = data.get("stage", "")
        if stage:
            stages_seen.add(stage)
        if data["status"] in ("completed", "failed"):
            break
        time.sleep(0.1)

    assert len(stages_seen) > 0


def test_failed_task_has_error_message(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    app = create_app()
    client = TestClient(app)

    resp = client.post("/api/tasks/transcribe", json={
        "source": "/nonexistent/file.wav",
        "provider": "fake",
        "model": "fake",
    })
    task_id = resp.json()["task_id"]

    for _ in range(30):
        data = client.get(f"/api/tasks/{task_id}").json()
        if data["status"] == "failed":
            break
        time.sleep(0.1)

    final = client.get(f"/api/tasks/{task_id}").json()
    assert final["status"] == "failed"
    assert len(final["error_message"]) > 0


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


@need_whisper
def test_whisper_transcribe_audio(tmp_path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))

    wav_file = tmp_path / "test_tone.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
            "-ar", "16000", "-ac", "1", "-sample_fmt", "s16",
            str(wav_file),
        ],
        capture_output=True,
        check=True,
    )

    app = create_app()
    client = TestClient(app)

    resp = client.post("/api/tasks/transcribe", json={
        "source": str(wav_file),
        "provider": "whisper",
        "model": "tiny",
    })
    assert resp.status_code == 200
    task_id = resp.json()["task_id"]

    for _ in range(60):
        data = client.get(f"/api/tasks/{task_id}").json()
        if data["status"] in ("completed", "failed"):
            break
        time.sleep(1.0)

    final = client.get(f"/api/tasks/{task_id}").json()
    assert final.get("stage") is not None

    if final["status"] == "completed":
        assert final.get("result_path")
    else:
        assert final["status"] == "failed"
        assert "empty transcript" in final.get("error_message", "")


@need_whisper
def test_whisper_model_load_works():
    import whisper
    model = whisper.load_model("tiny")
    assert model is not None
