"""测试用 fake 组件，替代真实下载和转写。"""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

_vendor_path = Path(__file__).resolve().parent.parent.parent.parent / "vendor" / "bili2text-core" / "src"
if str(_vendor_path) not in sys.path:
    sys.path.insert(0, str(_vendor_path))

from b2t.downloaders.base import Downloader
from b2t.models import DownloadResult, SourceRef
from b2t.progress import ProgressReporter
from b2t.transcribers.base import Transcriber
from b2t.config import Settings
from b2t.pipeline import B2TPipeline


class FakeDownloader(Downloader):
    name = "fake"

    def download(self, source: SourceRef, settings: Settings, *, progress=None) -> DownloadResult:
        if progress:
            progress.running("downloading", message="fake_download", stage_progress=0.5)
            progress.running("downloading", message="fake_download", stage_progress=1.0)
        return DownloadResult(
            source=source,
            video_path=Path("/tmp/fake_video.mp4"),
            title=f"fake: {source.display_name}",
            webpage_url=source.raw_input,
            metadata={"title": source.display_name},
        )


class FakeTranscriber(Transcriber):
    name = "fake"
    model_name = "fake"

    def transcribe(
        self,
        audio_path: Path,
        *,
        prompt: str | None = None,
        progress: ProgressReporter | None = None
    ) -> dict[str, Any]:
        if progress:
            progress.running("transcribing", message="fake_transcribe", stage_progress=0.5)
            progress.running("transcribing", message="fake_transcribe", stage_progress=1.0)
        return {
            "text": f"[transcribed from {audio_path.name}]",
            "segments": [],
            "language": "zh",
            "device": "cpu",
            "model": "fake",
        }


def build_fake_pipeline(settings: Settings) -> B2TPipeline:
    return B2TPipeline(
        settings=settings,
        downloader=FakeDownloader(),
        transcriber=FakeTranscriber(),
    )
