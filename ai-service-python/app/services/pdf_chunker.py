"""Format-aware document chunking.

Parser strategies in :mod:`app.parsers` turn a file into logical segments;
this module applies the existing fixed-window chunking to those segments.
Every chunk keeps the 1-based ``page_number`` of its source segment plus a
globally increasing ``chunk_index``. Chunks never span segments, which keeps
citations precise.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path

from app.parsers import get_parser
from app.parsers.base import ParsedSegment
from app.parsers.pdf_parser import PdfParser
from app.parsers.text_utils import normalize_text

# Chunk defaults mirror the values in app.config.Settings.
DEFAULT_CHUNK_SIZE = 600
DEFAULT_CHUNK_OVERLAP = 100


@dataclass
class Chunk:
    """A single text chunk with its provenance."""

    page_number: int          # 1-based page or logical segment number
    chunk_index: int          # global, monotonically increasing, 0-based
    content: str

    def __post_init__(self) -> None:
        if self.page_number < 1:
            raise ValueError("page_number must be 1-based (>= 1)")
        if self.chunk_index < 0:
            raise ValueError("chunk_index must be >= 0")


@dataclass
class ChunkingResult:
    chunks: list[Chunk] = field(default_factory=list)
    page_count: int = 0
    pages_with_text: int = 0

    @property
    def chunk_count(self) -> int:
        return len(self.chunks)

    @property
    def has_text(self) -> bool:
        return bool(self.chunks)


def _validate_chunk_params(chunk_size: int, chunk_overlap: int) -> None:
    if chunk_size <= 0:
        raise ValueError("chunk_size must be > 0")
    if chunk_overlap < 0:
        raise ValueError("chunk_overlap must be >= 0")
    if chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be smaller than chunk_size")


def chunk_text(
    text: str,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
) -> list[str]:
    """Split a single segment's text into overlapping fixed-size windows.

    ``chunk_size`` counts characters, not tokens. ``chunk_overlap`` characters
    are repeated at the start of the next window so no sentence is cut in half
    without context on either side.
    """
    _validate_chunk_params(chunk_size, chunk_overlap)

    cleaned = text.strip()
    if not cleaned:
        return []

    if len(cleaned) <= chunk_size:
        return [cleaned]

    step = chunk_size - chunk_overlap
    pieces: list[str] = []
    start = 0
    text_len = len(cleaned)

    while start < text_len:
        end = min(start + chunk_size, text_len)
        piece = cleaned[start:end].strip()
        if piece:
            pieces.append(piece)
        if end >= text_len:
            break
        start += step

    return pieces


def chunk_segments(
    segments: Iterable[ParsedSegment],
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
    page_count: int | None = None,
) -> ChunkingResult:
    """Chunk parsed segments while preserving their source numbering."""
    _validate_chunk_params(chunk_size, chunk_overlap)

    result = ChunkingResult()
    page_numbers: list[int] = []
    global_index = 0

    for segment in segments:
        page_numbers.append(segment.page_number)
        text = normalize_text(segment.text)
        if not text:
            continue

        result.pages_with_text += 1
        for piece in chunk_text(text, chunk_size, chunk_overlap):
            result.chunks.append(
                Chunk(
                    page_number=segment.page_number,
                    chunk_index=global_index,
                    content=piece,
                )
            )
            global_index += 1

    result.page_count = (
        page_count if page_count is not None else max(page_numbers, default=0)
    )
    return result


def extract_pages(path: str | Path) -> list[tuple[int, str]]:
    """Extract normalized PDF text per page. Blank pages are omitted.

    Returns a list of ``(page_number, text)`` with 1-based page numbers.
    """
    parser = PdfParser()
    return [(segment.page_number, segment.text) for segment in parser.parse(Path(path))]


def chunk_document(
    path: str | Path,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
) -> ChunkingResult:
    """Parse a supported document and chunk it with the shared pipeline."""
    document_path = Path(path)
    if not document_path.exists():
        raise FileNotFoundError(f"Document not found: {document_path}")

    parser = get_parser(document_path)
    segments = parser.parse(document_path)
    return chunk_segments(
        segments,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        page_count=parser.page_count or None,
    )


def chunk_pdf(
    path: str | Path,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
) -> ChunkingResult:
    """Backward-compatible PDF-only entry point used by older callers/tests."""
    parser = PdfParser()
    segments = parser.parse(Path(path))
    return chunk_segments(
        segments,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        page_count=parser.page_count or None,
    )
