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
