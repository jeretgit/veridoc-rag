"""Plain-text and Markdown parser strategy."""

from __future__ import annotations

import re
from pathlib import Path

from .base import DocumentParser, ParsedSegment
from .text_utils import split_long_text

MAX_SEGMENT_CHARS = 2500
_ENCODINGS = ("utf-8-sig", "utf-8", "gb18030", "latin-1")
_MARKDOWN_HEADING_RE = re.compile(r"^\s{0,3}#{1,2}\s+\S")


class TextMarkdownParser(DocumentParser):
    """Read ``.md`` / ``.txt`` and split Markdown at H1/H2 headings."""

    supported_extensions = (".md", ".txt")

    def parse(self, file_path: Path) -> list[ParsedSegment]:
        text_path = Path(file_path)
        if not text_path.exists():
            raise FileNotFoundError(f"Text document not found: {text_path}")

        text = _read_text(text_path)
        if text_path.suffix.lower() == ".md":
            sections = _split_markdown_sections(text)
        else:
            sections = [text]

        segments: list[ParsedSegment] = []
        for section in sections:
            for piece in split_long_text(section, MAX_SEGMENT_CHARS):
                if piece.strip():
                    segments.append(
                        ParsedSegment(page_number=len(segments) + 1, text=piece)
                    )
        return segments


def _read_text(path: Path) -> str:
    """Decode bytes using the encodings commonly found in Chinese documents."""
    raw = path.read_bytes()
    for encoding in _ENCODINGS:
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    # latin-1 is the final fallback and decodes every byte sequence.
    return raw.decode("latin-1", errors="replace")


def _split_markdown_sections(text: str) -> list[str]:
    """Split at H1/H2 ATX headings, keeping each heading with its section."""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    sections: list[str] = []
    current: list[str] = []

    for line in lines:
        if _MARKDOWN_HEADING_RE.match(line):
            if current and "\n".join(current).strip():
                sections.append("\n".join(current))
            current = [line]
        else:
            current.append(line)

    if current and "\n".join(current).strip():
        sections.append("\n".join(current))

    return sections
