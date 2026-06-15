import json
from pathlib import Path

from fastapi.testclient import TestClient

from main import create_app


def test_get_config_returns_defaults(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))
    app = create_app()
    client = TestClient(app)
    response = client.get("/api/config")
    assert response.status_code == 200
    data = response.json()
    assert "language" in data
    assert data["language"] == "zh-CN"
    assert data["is_configured"] is False


def test_put_config_saves_and_returns(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("B2T_DATA_DIR", str(tmp_path))
    app = create_app()
    client = TestClient(app)

    payload = {
        "language": "en-US",
        "enabled_providers": ["whisper"],
        "default_provider": "whisper",
    }
    response = client.put("/api/config", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["language"] == "en-US"
    assert data["enabled_providers"] == ["whisper"]
    assert data["is_configured"] is True

    config_file = tmp_path / "config.json"
    assert config_file.exists()
    saved = json.loads(config_file.read_text())
    assert saved["language"] == "en-US"
