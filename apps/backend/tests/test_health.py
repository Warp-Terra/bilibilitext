from fastapi.testclient import TestClient

from main import create_app


def test_health_returns_ok():
    app = create_app()
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "version" in data
    assert isinstance(data["ffmpeg_available"], bool)
    assert isinstance(data["whisper_available"], bool)


def test_health_version_format():
    app = create_app()
    client = TestClient(app)
    response = client.get("/health")
    data = response.json()
    assert data["version"] == "0.1.0"
