"""Internal configuration endpoint.

The frontend needs two things it cannot know on its own:

* the server-side defaults (chat model, top-k, similarity floor, chunking),
  so the Local Settings panel can offer "restore defaults" honestly;
* which chat models the host actually has installed, so the Chat Model picker
  never offers an embedding model that will fail at request time.

Model discovery is strictly best-effort. Ollama is often not running, and a
settings panel that 500s because of it would be worse than one showing an
empty list — so every failure degrades to ``available_models: []``.
"""

from __future__ import annotations

import logging

import httpx  # noqa: F401 - kept as the patch point for existing discovery tests
from fastapi import APIRouter
from pydantic import BaseModel

from app.config import Settings, settings as default_settings
from app.services.ollama_http import create_ollama_client, describe_ollama_error

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal", tags=["internal"])

# Discovery must never hold the settings panel hostage. Ollama answers
# /api/tags in milliseconds when it is up; if it is not, we want to give up
# fast rather than block the UI.
OLLAMA_TAGS_TIMEOUT_SECONDS = 3.0

# Ollama lists every installed model, including embedding and rerank models
# that cannot answer a chat completion. These markers identify those entries
# from either the model name or the metadata returned by /api/tags.
_EMBEDDING_NAME_MARKERS = ("embed", "bge-", "e5-", "minilm", "rerank")
_EMBEDDING_FAMILY_MARKERS = ("bert", "nomic-bert")


class ConfigResponse(BaseModel):
    llm_provider: str
    chat_model: str
    embedding_model: str
    top_k: int
    min_similarity_score: float
    chunk_size: int
    chunk_overlap: int
    available_models: list[str]


def _model_name(model_entry: dict) -> str:
    """Return the first non-empty model identifier from an /api/tags entry."""
    for key in ("model", "name"):
        value = model_entry.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _detail_labels(model_entry: dict) -> list[str]:
    """Collect family labels from ``details.family`` / ``details.families``."""
    details = model_entry.get("details")
    if not isinstance(details, dict):
        return []

    labels: list[str] = []
    for key in ("family", "families"):
        value = details.get(key)
        if isinstance(value, str):
            labels.append(value)
        elif isinstance(value, (list, tuple, set)):
            labels.extend(item for item in value if isinstance(item, str))
    return labels


def is_embedding_model(model_entry: dict) -> bool:
    """Whether an Ollama model entry is an embedding or rerank model.

    Name matching is case-insensitive. Family metadata is checked as a
    fallback because some builds expose an opaque model name while still
    reporting ``bert`` / ``nomic-bert`` in ``details``.
    """
    name = _model_name(model_entry).lower()
    if any(marker in name for marker in _EMBEDDING_NAME_MARKERS):
        return True

    family = " ".join(_detail_labels(model_entry)).lower()
    return any(marker in family for marker in _EMBEDDING_FAMILY_MARKERS)


def fetch_ollama_models(base_url: str, timeout: float = OLLAMA_TAGS_TIMEOUT_SECONDS) -> list[str]:
    """Return the chat model names installed on the host, or ``[]`` on any problem.

    ``/api/tags`` responds with ``{"models": [{"name": "llama3.1:8b", ...}]}``.
    Embedding and rerank models are filtered out so the Chat Model picker only
    offers models that can answer chat requests. Nothing here may raise:
    callers treat an empty list as "discovery failed".
    """
    url = f"{(base_url or '').rstrip('/')}/api/tags"

    try:
        with create_ollama_client(base_url, timeout=timeout) as client:
            response = client.get(url)
            response.raise_for_status()
            data = response.json()
    except Exception as exc:  # noqa: BLE001 - discovery is best-effort by design
        logger.warning(
            "Could not list Ollama models from %s: %s",
            url,
            describe_ollama_error(exc, base_url),
        )
        return []

    raw_models = data.get("models") if isinstance(data, dict) else None
    if not isinstance(raw_models, list):
        logger.warning("Unexpected /api/tags payload from %s; ignoring", url)
        return []

    names: list[str] = []
    for entry in raw_models:
        if not isinstance(entry, dict):
            continue
        if is_embedding_model(entry):
            continue
        # Prefer the explicit model field, fall back to the legacy name field.
        name = _model_name(entry)
        if name:
            names.append(name)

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
