"""PDF parser strategy backed by PyMuPDF."""

from __future__ import annotations

import logging
from pathlib import Path

import fitz  # PyMuPDF

from .base import DocumentParser, ParsedSegment
from .text_utils import normalize_text

logger = logging.getLogger(__name__)


class PdfParser(DocumentParser):
    """Extract one segment per PDF page, skipping pages without text."""

    supported_extensions = (".pdf",)

    def __init__(self) -> None:
        self._page_count = 0

    @property
    def page_count(self) -> int:
        return self._page_count

    def parse(self, file_path: Path) -> list[ParsedSegment]:
        pdf_path = Path(file_path)
        if not pdf_path.exists():
            raise FileNotFoundError(f"PDF not found: {pdf_path}")

        self._page_count = 0
        segments: list[ParsedSegment] = []

        with fitz.open(pdf_path) as doc:
            self._page_count = doc.page_count
            for page_index, page in enumerate(doc):
                page_number = page_index + 1
                try:
                    raw = page.get_text("text")
                except Exception as exc:  # a corrupt page shouldn't kill the doc
                    logger.warning(
                        "Failed to extract text from page %d: %s", page_number, exc
                    )
                    continue

                text = normalize_text(raw)
                if not text:
                    # Scanned/image-only page — nothing usable here.
                    logger.debug("Skipping blank page %d", page_number)
                    continue

                segments.append(ParsedSegment(page_number=page_number, text=text))

        return segments
