"""Extension-based parser factory."""

from __future__ import annotations

from pathlib import Path

from .base import DocumentParser
from .docx_parser import DocxParser
from .pdf_parser import PdfParser
from .text_markdown_parser import TextMarkdownParser

_PARSER_TYPES: tuple[type[DocumentParser], ...] = (
    PdfParser,
    DocxParser,
    TextMarkdownParser,
)


def get_parser(file_path: Path) -> DocumentParser:
    """Return the parser strategy registered for ``file_path``'s extension.

    Matching is case-insensitive. Unsupported formats raise ``ValueError``
    with the supported extension list so the ingestion endpoint can surface a
    clear 422 response.
    """
    suffix = Path(file_path).suffix.lower()

    for parser_type in _PARSER_TYPES:
        if suffix in parser_type.supported_extensions:
            return parser_type()

    supported = ", ".join(
        sorted(
            {
                extension
                for parser_type in _PARSER_TYPES
                for extension in parser_type.supported_extensions
            }
        )
    )
    raise ValueError(
        f"Unsupported document format '{suffix or '<no extension>'}'. "
        f"Supported formats: {supported}"
    )
