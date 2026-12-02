"""Unit tests for GET /internal/config.

Ollama is never contacted for real: ``httpx.Client`` is patched so the tests
cover the happy path and every degradation path deterministically.
"""

from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.api import config as config_module
from app.api.config import build_config_response, fetch_ollama_models, is_embedding_model
from app.config import Settings
from app.main import app

client = TestClient(app)


def _settings(**overrides) -> Settings:
    """Settings with the ambient environment fully overridden."""
    base = {
        "llm_provider": "ollama",
        "ollama_base_url": "http://ollama.test:11434",
        "chat_model": "llama3.1:8b",
        "embedding_model": "nomic-embed-text",
        "top_k": 5,
        "min_similarity_score": 0.35,
        "chunk_size": 600,
        "chunk_overlap": 100,
    }
    base.update(overrides)
    return Settings(**base)


def _mock_httpx(status_code: int = 200, json_body=None, side_effect=None) -> MagicMock:
    """Patch target friendly fake for ``httpx.Client`` used as a context manager."""
    response = MagicMock()
    response.status_code = status_code
    response.json.return_value = json_body if json_body is not None else {}

    if side_effect is not None:
        response.raise_for_status.side_effect = side_effect

    inner = MagicMock()
    inner.get.return_value = response

    context_manager = MagicMock()
    context_manager.__enter__.return_value = inner
    context_manager.__exit__.return_value = False

    return MagicMock(return_value=context_manager)


# --------------------------------------------------------------------------
# Model discovery
# --------------------------------------------------------------------------

def test_fetch_ollama_models_reads_tags_payload_and_filters_embeddings():
    fake = _mock_httpx(
        json_body={
            "models": [
                {"name": "llama3.1:8b", "model": "llama3.1:8b"},
                {"name": "nomic-embed-text:latest", "model": "nomic-embed-text:latest"},
                {"name": "mxbai-embed-large", "model": "mxbai-embed-large"},
            ]
        }
    )

    with patch.object(config_module.httpx, "Client", fake):
        models = fetch_ollama_models("http://ollama.test:11434")

    assert models == ["llama3.1:8b"]
    _, kwargs = fake.call_args
    assert kwargs["timeout"] == config_module.OLLAMA_TAGS_TIMEOUT_SECONDS


def test_fetch_ollama_models_falls_back_to_legacy_name_field():
    fake = _mock_httpx(json_body={"models": [{"name": "mistral:7b"}]})

    with patch.object(config_module.httpx, "Client", fake):
        models = fetch_ollama_models("http://ollama.test:11434")

    assert models == ["mistral:7b"]


def test_fetch_ollama_models_deduplicates_and_sorts():
    fake = _mock_httpx(
        json_body={
            "models": [
                {"name": "b:1"},
                {"name": "a:1"},
                {"name": "b:1"},
            ]
        }
    )

    with patch.object(config_module.httpx, "Client", fake):
        models = fetch_ollama_models("http://ollama.test:11434")

    assert models == ["a:1", "b:1"]


def test_fetch_ollama_models_returns_empty_when_unreachable():
    """A dead Ollama must degrade to [], never raise."""
    fake = _mock_httpx(side_effect=ConnectionError("connection refused"))

    with patch.object(config_module.httpx, "Client", fake):
        assert fetch_ollama_models("http://ollama.test:11434") == []


def test_fetch_ollama_models_returns_empty_on_malformed_payload():
    fake = _mock_httpx(json_body={"unexpected": True})

    with patch.object(config_module.httpx, "Client", fake):
        assert fetch_ollama_models("http://ollama.test:11434") == []


def test_fetch_ollama_models_returns_empty_on_timeout():
    fake = _mock_httpx(side_effect=TimeoutError("timed out"))

    with patch.object(config_module.httpx, "Client", fake):
        assert fetch_ollama_models("http://ollama.test:11434") == []


# --------------------------------------------------------------------------
# Embedding-model filtering
# --------------------------------------------------------------------------

def test_is_embedding_model_keeps_chat_model():
    entry = {
        "name": "llama3.1:8b",
        "model": "llama3.1:8b",
        "details": {"family": "llama", "families": ["llama"]},
    }

    assert is_embedding_model(entry) is False


def test_is_embedding_model_filters_nomic_embed_text():
    entry = {
        "name": "nomic-embed-text:latest",
        "details": {"family": "nomic-bert", "families": ["nomic-bert"]},
    }

    assert is_embedding_model(entry) is True


def test_is_embedding_model_filters_mxbai_embed_large():
    assert is_embedding_model({"name": "mxbai-embed-large"}) is True


def test_is_embedding_model_filters_bert_family_without_name_marker():
    entry = {"name": "custom-model:latest", "details": {"families": ["bert"]}}

    assert is_embedding_model(entry) is True


def test_is_embedding_model_name_match_is_case_insensitive():
    assert is_embedding_model({"name": "BGE-M3:latest"}) is True


# --------------------------------------------------------------------------
# Response assembly
# --------------------------------------------------------------------------

def test_build_config_response_skips_discovery_for_non_ollama_provider():
    with patch.object(config_module, "fetch_ollama_models") as discover:
        payload = build_config_response(
            _settings(llm_provider="openai_compatible", openai_model="gpt-4o-mini")
        )

    discover.assert_not_called()
    assert payload.llm_provider == "openai_compatible"
    assert payload.available_models == []


def test_build_config_response_includes_discovered_models():
    with patch.object(config_module, "fetch_ollama_models", return_value=["llama3.1:8b"]):
        payload = build_config_response(_settings())

    assert payload.available_models == ["llama3.1:8b"]
    assert payload.chat_model == "llama3.1:8b"
    assert payload.embedding_model == "nomic-embed-text"
    assert payload.top_k == 5
    assert payload.min_similarity_score == 0.35
    assert payload.chunk_size == 600
    assert payload.chunk_overlap == 100


# --------------------------------------------------------------------------
# HTTP endpoint
# --------------------------------------------------------------------------

def test_get_config_returns_all_fields():
    with patch.object(
        config_module, "default_settings", _settings(top_k=7, min_similarity_score=0.55)
    ), patch.object(config_module, "fetch_ollama_models", return_value=["llama3.1:8b"]):
        response = client.get("/internal/config")

    assert response.status_code == 200
    body = response.json()
    assert body == {
        "llm_provider": "ollama",
        "chat_model": "llama3.1:8b",
        "embedding_model": "nomic-embed-text",
        "top_k": 7,
        "min_similarity_score": 0.55,
        "chunk_size": 600,
        "chunk_overlap": 100,
        "available_models": ["llama3.1:8b"],
    }


def test_get_config_does_not_fail_when_ollama_is_down():
    """The whole point: an unreachable Ollama yields 200 with an empty list."""
    unreachable = _mock_httpx(side_effect=ConnectionError("connection refused"))

    with patch.object(config_module, "default_settings", _settings()), patch.object(
        config_module.httpx, "Client", unreachable
    ):
        response = client.get("/internal/config")

    assert response.status_code == 200
    assert response.json()["available_models"] == []
