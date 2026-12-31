"""Shared Ollama HTTP client helpers.

Docker Desktop on Windows can try an IPv4 connection to
``host.docker.internal``, get ``ECONNREFUSED``, then fall back to IPv6 and
surface ``ENETUNREACH`` — hiding the real "Ollama is not listening" cause.
Binding the local socket to ``0.0.0.0`` keeps hostname targets on IPv4 while
leaving explicit IPv6 literals on the default transport.
"""

from __future__ import annotations

import ipaddress
from urllib.parse import urlsplit

import httpx

OLLAMA_DEFAULT_PORT = 11434


def _hostname(base_url: str) -> str:
    try:
        return urlsplit(base_url).hostname or ""
    except ValueError:
        return ""


def _is_ipv6_literal(host: str) -> bool:
    try:
        return ipaddress.ip_address(host).version == 6
    except ValueError:
        return False


def _target_port(base_url: str) -> int:
    try:
        return urlsplit(base_url).port or OLLAMA_DEFAULT_PORT
    except ValueError:
        return OLLAMA_DEFAULT_PORT


def create_ollama_client(base_url: str, timeout: float) -> httpx.Client:
    """Create an Ollama HTTP client that prefers IPv4 for hostnames."""
    host = _hostname(base_url)
    if host and not _is_ipv6_literal(host):
        transport = httpx.HTTPTransport(local_address="0.0.0.0")
        return httpx.Client(timeout=timeout, transport=transport)
    return httpx.Client(timeout=timeout)


def _short_detail(value: object, limit: int = 240) -> str:
    detail = " ".join(str(value).split())
    if len(detail) <= limit:
        return detail
    return detail[: limit - 1] + "…"


def describe_ollama_error(exc: Exception, base_url: str) -> str:
    """Return a concise, actionable Ollama error message with the target URL."""
    target = (base_url or "").rstrip("/") or "the configured Ollama URL"
    host = _hostname(base_url) or "the host"
    port = _target_port(base_url)

    if isinstance(exc, httpx.ConnectError):
        detail = _short_detail(exc) or exc.__class__.__name__
        return (
            f"Cannot connect to Ollama at {target}: {detail}. "
            f"Check that Ollama is running on {host} and port {port} is listening; "
            "from Docker use host.docker.internal and verify IPv4 connectivity."
        )
    if isinstance(exc, httpx.TimeoutException):
        detail = _short_detail(exc) or exc.__class__.__name__
        return f"Timed out contacting Ollama at {target}: {detail}"
    if isinstance(exc, httpx.HTTPStatusError):
        status = exc.response.status_code if exc.response is not None else "unknown"
        return f"Ollama returned HTTP {status} from {target}"
    return f"Ollama request to {target} failed: {_short_detail(exc)}"
