"""Application settings. Values come from environment variables or the project-root .env file.

API keys are only read here and never returned to the frontend or written to logs.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = PROJECT_ROOT / "backend"
APP_VERSION = "1.0.0"
PIPELINE_VERSION = "2026.12.1"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    deepseek_api_key: str = Field(default="", alias="DEEPSEEK_API_KEY")
    deepseek_base_url: str = Field(default="https://api.deepseek.com", alias="DEEPSEEK_BASE_URL")
    deepseek_model: str = Field(default="deepseek-flash", alias="DEEPSEEK_MODEL")
    deepseek_price_input_miss: float = Field(default=0.30, alias="DEEPSEEK_PRICE_INPUT_MISS_PER_M")
    deepseek_price_input_hit: float = Field(default=0.006, alias="DEEPSEEK_PRICE_INPUT_HIT_PER_M")
    deepseek_price_output: float = Field(default=1.20, alias="DEEPSEEK_PRICE_OUTPUT_PER_M")

    openai_api_key: str = Field(default="", alias="OPENAI_API_KEY")
    openai_transcription_model: str = Field(default="whisper-1", alias="OPENAI_TRANSCRIPTION_MODEL")
    openai_whisper_price_per_minute: float = Field(default=0.006, alias="OPENAI_WHISPER_PRICE_PER_MINUTE")
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")

    whisper_mode: str = Field(default="local", alias="WHISPER_MODE")
    whisper_local_model: str = Field(default="small", alias="WHISPER_LOCAL_MODEL")
    whisper_device: str = Field(default="cpu", alias="WHISPER_DEVICE")
    whisper_compute_type: str = Field(default="int8", alias="WHISPER_COMPUTE_TYPE")
    whisper_cpu_threads: int = Field(default=0, alias="WHISPER_CPU_THREADS")

    usd_to_twd: float = Field(default=32.0, alias="USD_TO_TWD")
    database_url: str = Field(default="sqlite:///./data/learning.db", alias="DATABASE_URL")
    materials_dirs: str = Field(default="./materials;..", alias="MATERIALS_DIRS")
    ai_provider: str = Field(default="auto", alias="AI_PROVIDER")  # auto | deepseek | mock
    backend_host: str = Field(default="127.0.0.1", alias="BACKEND_HOST")
    backend_port: int = Field(default=8000, alias="BACKEND_PORT")
    app_mode: str = Field(default="local", alias="APP_MODE")  # local | cloud
    supabase_url: str = Field(default="", alias="SUPABASE_URL")
    supabase_key: str = Field(default="", alias="SUPABASE_KEY")
    google_drive_api_key: str = Field(default="", alias="GOOGLE_DRIVE_API_KEY")
    frontend_url: str = Field(default="http://localhost:5173", alias="FRONTEND_URL")

    @property
    def data_dir(self) -> Path:
        return PROJECT_ROOT / "data"

    @property
    def resolved_database_url(self) -> str:
        url = self.database_url
        prefix = "sqlite:///"
        if url.startswith(prefix) and not url.startswith("sqlite:////"):
            rel = url[len(prefix):]
            p = Path(rel)
            if not p.is_absolute():
                p = (PROJECT_ROOT / rel).resolve()
            p.parent.mkdir(parents=True, exist_ok=True)
            return prefix + p.as_posix()
        return url

    @property
    def material_roots(self) -> list[Path]:
        roots: list[Path] = []
        for part in self.materials_dirs.split(";"):
            part = part.strip()
            if not part:
                continue
            p = Path(part)
            if not p.is_absolute():
                p = (PROJECT_ROOT / p).resolve()
            roots.append(p)
        return roots

    @property
    def deepseek_configured(self) -> bool:
        return bool(self.deepseek_api_key.strip())

    @property
    def openai_configured(self) -> bool:
        return bool(self.openai_api_key.strip())


DATA_SUBDIRS = [
    "courses", "transcripts", "audio", "videos", "screenshots", "exports", "cache",
    "uploads", "backups", "materials_cache", "logs", "models",
]


def ensure_dirs(settings: "Settings | None" = None) -> None:
    s = settings or get_settings()
    for sub in DATA_SUBDIRS:
        (s.data_dir / sub).mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    return Settings()
