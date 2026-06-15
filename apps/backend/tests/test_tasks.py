import time

from fastapi.testclient import TestClient

from main import create_app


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
