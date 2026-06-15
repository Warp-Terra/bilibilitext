from fastapi import APIRouter

from settings import get_data_dir

router = APIRouter()


@router.get("/config")
async def get_config() -> dict:
    """
    获取当前用户配置。
    首次启动时返回默认值，引导用户完成设置。
    """
    import json

    config_path = get_data_dir() / "config.json"

    defaults = {
        "language": "zh-CN",
        "enabled_providers": [],
        "enabled_features": [],
        "default_provider": "",
        "default_model": "small",
        "data_dir": str(get_data_dir()),
        "is_configured": False,
    }

    if config_path.exists():
        try:
            with open(config_path, "r", encoding="utf-8") as f:
                saved = json.load(f)
            defaults.update(saved)
            defaults["is_configured"] = True
        except (json.JSONDecodeError, IOError):
            pass

    return defaults


@router.put("/config")
async def update_config(payload: dict) -> dict:
    """
    更新用户配置。
    """
    import json

    data_dir = get_data_dir()
    data_dir.mkdir(parents=True, exist_ok=True)

    config_path = data_dir / "config.json"

    existing = {}
    if config_path.exists():
        try:
            with open(config_path, "r", encoding="utf-8") as f:
                existing = json.load(f)
        except (json.JSONDecodeError, IOError):
            pass

    existing.update(payload)
    existing["is_configured"] = True

    with open(config_path, "w", encoding="utf-8") as f:
        json.dump(existing, f, ensure_ascii=False, indent=2)

    return existing
