"""Application settings, validated once at start-up (fail fast on missing secrets)."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"
    database_url: str = Field(..., description="postgresql+psycopg://user:pass@host:port/db")
    jwt_secret: str = Field(..., min_length=32)
    public_origin: str = "http://localhost:3890"
    cookie_secure: bool = False
    storage_dir: str = "var/storage"

    # Demo mode: demo accounts are read-only, nightly reset, daily question cap
    demo_mode: bool = False
    demo_reset_time: str = "04:30"  # Europe/Berlin
    demo_daily_questions: int = 40
    seed_password: str = ""  # password of the private (non-demo) accounts created by the seeder
    demo_password: str = "WissensPilot-Demo-2026"  # noqa: S105 - public demo password, accounts are read-only

    # Retrieval and models
    embedder: Literal["fastembed", "hashing"] = "fastembed"
    embedding_model: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    embedding_cache_dir: str | None = None
    llm_provider: Literal["stub", "openai"] = "stub"
    openai_api_key: str = ""
    openai_base_url: str | None = None
    llm_daily_budget_cents: int = 50  # hard global cap per day for real provider spend

    # Abuse protection
    login_rate_per_minute: int = 10
    widget_rate_per_minute: int = 12
    trust_proxy_headers: bool = False

    ingest_inline: bool = False  # tests: index synchronously instead of via worker
    log_level: str = "INFO"

    @model_validator(mode="after")
    def _check(self) -> "Settings":
        if self.app_env == "production":
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production")
            if self.llm_provider == "openai" and not self.openai_api_key:
                raise ValueError("OPENAI_API_KEY is required when LLM_PROVIDER=openai")
        return self

    @property
    def effective_llm_provider(self) -> str:
        return "openai" if self.llm_provider == "openai" and self.openai_api_key else "stub"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
