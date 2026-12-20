"""Health and local environment diagnostics. Never returns API key values, only whether one is configured."""
from __future__ import annotations

import shutil
import subprocess
from typing import Any

from fastapi import APIRouter

from ..config import APP_VERSION, PIPELINE_VERSION, get_settings

router = APIRouter(tags=["system"])


@router.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "version": APP_VERSION, "pipeline": PIPELINE_VERSION}


def _tool_version(cmd: list[str]) -> dict[str, Any]:
    exe = shutil.which(cmd[0])
    if not exe:
        return {"installed": False, "path": None, "version": None}
    try:
        out = subprocess.run([exe, *cmd[1:]], capture_output=True, text=True, timeout=15, encoding="utf-8", errors="replace")
        line = (out.stdout or out.stderr).strip().splitlines()
        return {"installed": True, "path": exe, "version": line[0][:120] if line else None}
    except (OSError, subprocess.TimeoutExpired) as e:
        return {"installed": True, "path": exe, "version": None, "error": str(e)[:200]}


@router.get("/system/diagnostics")
def diagnostics() -> dict[str, Any]:
    s = get_settings()
    try:
        import yt_dlp

        ytdlp = {"installed": True, "version": yt_dlp.version.__version__}
    except ImportError:
        ytdlp = {"installed": False, "version": None}
    try:
        import yt_dlp_ejs  # noqa: F401

        ejs = True
    except ImportError:
        ejs = False
    usage = shutil.disk_usage(s.data_dir)
    return {
        "app_version": APP_VERSION,
        "yt_dlp": ytdlp,
        "yt_dlp_ejs": ejs,
        "deno": _tool_version(["deno", "--version"]),
        "ffmpeg": _tool_version(["ffmpeg", "-version"]),
        "ffprobe": _tool_version(["ffprobe", "-version"]),
        "disk": {"free_gb": round(usage.free / 1e9, 1), "total_gb": round(usage.total / 1e9, 1)},
        "providers": {
            "deepseek_configured": s.deepseek_configured,
            "deepseek_model": s.deepseek_model,
            "openai_configured": s.openai_configured,
            "gemini_configured": bool(s.gemini_api_key.strip()),
            "ai_provider": s.ai_provider,
        },
        "whisper": {"mode": s.whisper_mode, "model": s.whisper_local_model, "device": s.whisper_device,
                    "compute_type": s.whisper_compute_type},
    }
