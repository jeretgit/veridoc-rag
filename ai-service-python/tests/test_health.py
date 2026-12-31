"""Unit tests for the real Ollama health probe."""

from unittest.mock import MagicMock, patch

import httpx
from fastapi.testclient import TestClient

from app import main as main_module
from app.config import Settings
from app.main import app
from app.services import health as health_module
from app.services.health import build_health_response

client = TestClient(app)


def _settings(**overrides) -> Settings:
    base = {
        "llm_provider": "ollama",
        "ollama_base_url": "http://ollama.test:11434",
        "embedding_model": "nomic-embed-text",
    }
    base.update(overrides)
    return Settings(**base)


def _mock_client(json_body=None, side_effect=None) -> MagicMock:
    response = MagicMock()
    response.raise_for_status.return_value = None
    response.json.return_value = json_body if json_body is not None else {}

    inner = MagicMock()
    if side_effect is not None:
        inner.get.side_effect = side_effect
    else:
        inner.get.return_value = response

    context_manager = MagicMock()
    context_manager.__enter__.return_value = inner
    context_manager.__exit__.return_value = False
    return MagicMock(return_value=context_manager)


def test_health_is_ok_when_ollama_and_embedding_model_are_ready():
    fake = _mock_client(
        json_body={
            "models": [
                {"name": "llama3.1:8b"},
                {"name": "nomic-embed-text:latest"},
            ]
        }
    )

    with patch.object(health_module, "create_ollama_client", fake):
        payload = build_health_response(_settings())

    assert payload == {
        "status": "ok",
        "llm_provider": "ollama",
        "ollamaStatus": "up",
        "embeddingModelReady": True,
        "availableModels": ["llama3.1:8b", "nomic-embed-text:latest"],
    }
    assert "ollamaError" not in payload


def test_health_is_degraded_when_embedding_model_is_missing():
    fake = _mock_client(json_body={"models": [{"name": "llama3.1:8b"}]})

    with patch.object(health_module, "create_ollama_client", fake):
        payload = build_health_response(_settings())

    assert payload["status"] == "degraded"
    assert payload["ollamaStatus"] == "up"
    assert payload["embeddingModelReady"] is False
    assert payload["availableModels"] == ["llama3.1:8b"]
    assert "nomic-embed-text" in payload["ollamaError"]


def test_health_reports_connection_failure_with_target_and_hint():
    fake = _mock_client(
        side_effect=httpx.ConnectError("All connection attempts failed")
    )

    with patch.object(health_module, "create_ollama_client", fake):
        payload = build_health_response(_settings())

    assert payload["status"] == "degraded"
    assert payload["ollamaStatus"] == "down"
    assert payload["embeddingModelReady"] is False
    assert payload["availableModels"] == []
    error = payload["ollamaError"]
    assert "Cannot connect to Ollama" in error
    assert "http://ollama.test:11434" in error
    assert "port 11434" in error


def test_health_reports_timeout_with_target():
    fake = _mock_client(side_effect=httpx.TimeoutException("timed out"))

    with patch.object(health_module, "create_ollama_client", fake):
        payload = build_health_response(_settings())

    assert payload["ollamaStatus"] == "down"
    assert "Timed out contacting Ollama" in payload["ollamaError"]
    assert "http://ollama.test:11434" in payload["ollamaError"]


def test_health_endpoint_exposes_probe_fields():
    fake = _mock_client(
        json_body={"models": [{"name": "nomic-embed-text:latest"}]}
    )

    with patch.object(health_module, "create_ollama_client", fake), patch.object(
        main_module, "settings", _settings()
    ):
        response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["ollamaStatus"] == "up"
    assert body["embeddingModelReady"] is True
    assert body["availableModels"] == ["nomic-embed-text:latest"]


def test_health_endpoint_does_not_report_ok_when_ollama_is_down():
    fake = _mock_client(
        side_effect=httpx.ConnectError("All connection attempts failed")
    )

    with patch.object(health_module, "create_ollama_client", fake), patch.object(
        main_module, "settings", _settings()
    ):
        response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "degraded"
    assert body["ollamaStatus"] == "down"
    assert body["embeddingModelReady"] is False
    assert "Cannot connect to Ollama" in body["ollamaError"]
