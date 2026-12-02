"""Text cleanup and segmentation helpers shared by parser strategies."""

from __future__ import annotations

import re

_WHITESPACE_RE = re.compile(r"[ \t\u00a0\u2000-\u200a\u3000]+")
_BLANK_LINES_RE = re.compile(r"\n{3,}")


def normalize_text(raw: str) -> str:
    """Collapse horizontal whitespace and excessive blank lines."""
    if not raw:
        return ""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = _WHITESPACE_RE.sub(" ", text)
    # Drop trailing spaces on each line, keep intentional line breaks.
    text = "\n".join(line.strip() for line in text.split("\n"))
    text = _BLANK_LINES_RE.sub("\n\n", text)
    return text.strip()


def split_long_text(text: str, max_chars: int = 2500) -> list[str]:
    """Split text into paragraph-friendly pieces of at most ``max_chars``.

    Prefers a blank-line boundary, then a single newline, then a space, and
    finally a hard character cut for unbroken content (e.g. a long table row).
    """
    if max_chars <= 0:
        raise ValueError("max_chars must be > 0")

    cleaned = text.strip()
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]

    pieces: list[str] = []
    remaining = cleaned

    while len(remaining) > max_chars:
        window = remaining[:max_chars]
        cut = window.rfind("\n\n")
        if cut < max_chars // 2:
            cut = window.rfind("\n")
        if cut < max_chars // 2:
            cut = window.rfind(" ")
        if cut < max_chars // 2 or cut <= 0:
            cut = max_chars

        piece = remaining[:cut].strip()
        if piece:
            pieces.append(piece)
        remaining = remaining[cut:].strip()

    if remaining:
        pieces.append(remaining)

    return pieces
