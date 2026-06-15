"""
应用环境变量和路径工具。
"""

import os
from pathlib import Path


def get_app_root() -> Path:
    return Path(os.getenv("B2T_APP_DIR", Path(__file__).resolve().parent.parent))


def get_data_dir() -> Path:
    path = os.getenv("B2T_DATA_DIR")
    if path:
        return Path(path)
    return get_app_root() / "data"


def get_bin_dir() -> Path:
    path = os.getenv("B2T_BIN_DIR")
    if path:
        return Path(path)
    return get_app_root() / "bin"


def get_models_dir() -> Path:
    path = os.getenv("B2T_MODELS_DIR")
    if path:
        return Path(path)
    return get_app_root() / "models"
