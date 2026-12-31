"""Tests for Ollama transport preference and error formatting."""

from unittest.mock import patch

import httpx

from app.services import ollama_http


def test_create_client_binds_ipv4_for_hostnames():
    with patch.object(ollama_http.httpx, "HTTPTransport") as transport, patch.object(
        ollama_http.httpx, "Client"
    ) as client:
        ollama_http.create_ollama_client(
            "http://host.docker.internal:11434", timeout=2.5
        )

    transport.assert_called_once_with(local_address="0.0.0.0")
    assert client.call_args.kwargs["transport"] is transport.return_value
    assert client.call_args.kwargs["timeout"] == 2.5


def test_create_client_keeps_default_transport_for_ipv6_literal():
    with patch.object(ollama_http.httpx, "HTTPTransport") as transport, patch.object(
        ollama_http.httpx, "Client"
    ) as client:
        ollama_http.create_ollama_client("http://[::1]:11434", timeout=2.5)

    transport.assert_not_called()
    assert "transport" not in client.call_args.kwargs
    assert client.call_args.kwargs["timeout"] == 2.5


def test_describe_connect_error_includes_target_and_ipv4_hint():
    message = ollama_http.describe_ollama_error(
        httpx.ConnectError("All connection attempts failed"),
        "http://host.docker.internal:11434",
    )

    assert "Cannot connect to Ollama" in message
    assert "http://host.docker.internal:11434" in message
    assert "port 11434" in message
    assert "IPv4" in message


def test_describe_timeout_includes_target():
    message = ollama_http.describe_ollama_error(
        httpx.TimeoutException("timed out"),
        "http://ollama.test:11434",
    )

    assert "Timed out contacting Ollama" in message
    assert "http://ollama.test:11434" in message
