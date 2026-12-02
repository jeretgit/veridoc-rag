"""Internal configuration endpoint.

The frontend needs two things it cannot know on its own:

* the server-side defaults (chat model, top-k, similarity floor, chunking),
  so the Local Settings panel can offer "restore defaults" honestly;
* which models the host actually has installed, so the Chat Model picker
  never offers a model that will fail at request time.

Model discovery is strictly best-effort. Ollama is often not running, and a
settings panel that 500s because of it would be worse than one showing an
empty list — so every failure degrades to ``available_models: []``.
"""

from __future__ import annotations

import logging

import httpx
from fastapi import APIRouter
from pydantic import BaseModel

from app.config import Settings, settings as default_settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal", tags=["internal"])

# Discovery must never hold the settings panel hostage. Ollama answers
# /api/tags in milliseconds when it is up; if it is not, we want to give up
# fast rather than block the UI.
OLLAMA_TAGS_TIMEOUT_SECONDS = 3.0


class ConfigResponse(BaseModel):
    llm_provider: str
    chat_model: str
    embedding_model: str
    top_k: int
    min_similarity_score: float
    chunk_size: int
    chunk_overlap: int
    available_models: list[str]


def fetch_ollama_models(base_url: str, timeout: float = OLLAMA_TAGS_TIMEOUT_SECONDS) -> list[str]:
    """Return the model names installed on the host, or ``[]`` on any problem.

    ``/api/tags`` responds with ``{"models": [{"name": "llama3.1:8b", ...}]}``.
    Nothing here may raise: callers treat an empty list as "discovery failed".
    """
    url = f"{(base_url or '').rstrip('/')}/api/tags"

    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.get(url)
            response.raise_for_status()
            data = response.json()
    except Exception as exc:  # noqa: BLE001 - discovery is best-effort by design
        logger.warning("Could not list Ollama models from %s: %s", url, exc)
        return []

    raw_models = data.get("models") if isinstance(data, dict) else None
    if not isinstance(raw_models, list):
        logger.warning("Unexpected /api/tags payload from %s; ignoring", url)
        return []

    names: list[str] = []
    for entry in raw_models:
        if not isinstance(entry, dict):
            continue
        # Prefer the explicit model field, fall back to the legacy name field.
        name = entry.get("model") or entry.get("name")
        if isinstance(name, str) and name.strip():
            names.append(name.strip())

    # Stable, de-duplicated output keeps the dropdown order deterministic.
    return sorted(set(names))


def build_config_response(settings: Settings) -> ConfigResponse:
    """Snapshot the effective settings plus the discoverable model list."""
    provider = (settings.llm_provider or "ollama").strip().lower()

    available_models: list[str] = []
    if provider == "ollama":
        available_models = fetch_ollama_models(settings.ollama_base_url)

    return ConfigResponse(
        llm_provider=provider,
        chat_model=settings.chat_model,
        embedding_model=settings.embedding_model,
        top_k=settings.top_k,
        min_similarity_score=settings.min_similarity_score,
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
        available_models=available_models,
    )


@router.get("/config", response_model=ConfigResponse)
def get_config() -> ConfigResponse:
    """Return default parameters and locally available chat models."""
    return build_config_response(default_settings)
