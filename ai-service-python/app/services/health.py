"""Real dependency health checks for the AI service."""

from __future__ import annotations

import logging

from app.config import Settings
from app.services.ollama_http import create_ollama_client, describe_ollama_error

logger = logging.getLogger(__name__)

# Keep the health probe bounded so a dead Ollama never hangs the UI.
OLLAMA_HEALTH_TIMEOUT_SECONDS = 2.5


def build_health_response(
    settings: Settings,
    timeout: float = OLLAMA_HEALTH_TIMEOUT_SECONDS,
) -> dict:
    """Probe Ollama's ``/api/tags`` and report real readiness.

    ``status`` stays ``ok`` only when Ollama is reachable and the configured
    embedding model is installed. Any failure is reported as ``degraded`` with
    a concrete ``ollamaError`` instead of silently returning ``ok``.
    """
    provider = (settings.llm_provider or "ollama").strip().lower()
    base_url = (settings.ollama_base_url or "").rstrip("/")
    configured_model = (settings.embedding_model or "").strip()

    base_response = {
        "llm_provider": provider,
        "ollamaStatus": "down",
        "embeddingModelReady": False,
        "availableModels": [],
    }

    if provider != "ollama":
        return {
            "status": "degraded",
            **base_response,
            "ollamaError": (
                f"Ollama health probe is unavailable for LLM_PROVIDER '{provider}'"
            ),
        }

    url = f"{base_url}/api/tags"
    try:
        with create_ollama_client(base_url, timeout=timeout) as client:
            response = client.get(url)
            response.raise_for_status()
            payload = response.json()
    except Exception as exc:  # noqa: BLE001 - health reports failures, never raises
        error = describe_ollama_error(exc, base_url)
        logger.warning("Ollama health probe failed for %s: %s", url, error)
        return {
            "status": "degraded",
            **base_response,
            "ollamaError": error,
        }

    raw_models = payload.get("models") if isinstance(payload, dict) else None
    if not isinstance(raw_models, list):
        error = f"Ollama returned an unexpected /api/tags payload from {base_url}"
        logger.warning(error)
        return {
            "status": "degraded",
            **base_response,
            "ollamaError": error,
        }

    names: list[str] = []
    for entry in raw_models:
        if not isinstance(entry, dict):
            continue
        name = entry.get("model") or entry.get("name")
        if isinstance(name, str) and name.strip():
            names.append(name.strip())

    available_models = sorted(set(names))
    embedding_ready = _model_is_available(configured_model, available_models)

    if not embedding_ready:
        error = (
            f"Embedding model '{configured_model}' is not installed in Ollama"
            if configured_model
            else "No embedding model is configured"
        )
        logger.warning("Ollama is up but embedding model is missing: %s", error)
        return {
            "status": "degraded",
            "llm_provider": provider,
            "ollamaStatus": "up",
            "embeddingModelReady": False,
            "ollamaError": error,
            "availableModels": available_models,
        }

    return {
        "status": "ok",
        "llm_provider": provider,
        "ollamaStatus": "up",
        "embeddingModelReady": True,
        "availableModels": available_models,
    }


def _model_is_available(configured_model: str, available_models: list[str]) -> bool:
    """Match ``nomic-embed-text`` against Ollama's ``:latest`` style tags."""
    target = configured_model.strip().lower()
    if not target:
        return False

    for name in available_models:
        candidate = name.strip().lower()
        if candidate == target:
            return True
        if ":" not in target and candidate.split(":", 1)[0] == target:
            return True
    return False
