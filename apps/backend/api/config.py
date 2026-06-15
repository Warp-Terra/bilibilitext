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
