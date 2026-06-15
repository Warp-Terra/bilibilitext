"""
bili2text 核心适配层。

负责：
1. 将 vendor/bili2text-core 挂载到 Python path
2. 提供路径适配（B2T_APP_DIR、B2T_DATA_DIR、B2T_BIN_DIR）
3. 提供依赖检测（ffmpeg、引擎）
"""

import importlib.util
import os
import shutil
import sys
from pathlib import Path

_vendor_path = Path(__file__).resolve().parent.parent.parent / "vendor" / "bili2text-core" / "src"
if str(_vendor_path) not in sys.path:
    sys.path.insert(0, str(_vendor_path))

from settings import get_app_root, get_data_dir, get_bin_dir, get_models_dir


def check_ffmpeg() -> tuple[bool, str | None]:
    """检测 ffmpeg 是否可用。优先检查 bin/ 目录，然后系统 PATH。"""
    bin_ffmpeg = get_bin_dir() / "ffmpeg"
    if bin_ffmpeg.exists():
        return True, str(bin_ffmpeg)

    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return True, system_ffmpeg

    return False, None


def check_whisper_available() -> bool:
    """检测 whisper 是否已安装（不触发 import，避免加载 torch）。"""
    return importlib.util.find_spec("whisper") is not None


def check_provider(provider: str) -> bool:
    """检测指定的转写引擎是否可用。"""
    if provider == "whisper":
        try:
            import whisper  # noqa: F401
            return True
        except ImportError:
            return False
    elif provider == "volcengine":
        try:
            import requests  # noqa: F401
            return True
        except ImportError:
            return False
    return False


def get_adapter_settings():
    """获取适配后的 Settings 对象，使用我们的路径体系。"""
    from b2t.config import Settings

    data_dir = get_data_dir()
    return Settings.from_workspace(data_dir / "workspace")


def build_pipeline(provider_cfg, settings):
    """根据 ProviderConfig 构建 B2TPipeline。"""
    from b2t.downloaders import YtDlpDownloader
    from b2t.pipeline import B2TPipeline

    if provider_cfg.name == "whisper":
        from b2t.transcribers.whisper_local import LocalWhisperTranscriber
        transcriber = LocalWhisperTranscriber(model=provider_cfg.model)
    elif provider_cfg.name == "volcengine":
        from b2t.transcribers.volcengine import VolcengineFlashTranscriber
        transcriber = VolcengineFlashTranscriber(
            api_key=provider_cfg.api_key,
            app_key=provider_cfg.app_key,
            access_key=provider_cfg.access_key,
            resource_id=provider_cfg.resource_id,
            model_name=provider_cfg.model,
        )
    elif provider_cfg.name == "fake":
        from services.fake_provider import FakeTranscriber, FakeDownloader
        return B2TPipeline(
            settings=settings,
            downloader=FakeDownloader(),
            transcriber=FakeTranscriber(),
        )
    else:
        raise ValueError(f"不支持的引擎: {provider_cfg.name}")

    return B2TPipeline(
        settings=settings,
        downloader=YtDlpDownloader(),
        transcriber=transcriber,
    )
