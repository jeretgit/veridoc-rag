"""Shared contracts for the document parser strategies."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar


@dataclass(frozen=True)
class ParsedSegment:
    """A logical document segment with a 1-based source position.

    PDFs map this to a physical page. Formats without pages use sequential
    logical segments, which keeps the existing ``document_chunks.page_number``
    column useful without a schema migration.
    """

    page_number: int
    text: str

    def __post_init__(self) -> None:
        if self.page_number < 1:
            raise ValueError("page_number must be 1-based (>= 1)")


class DocumentParser(ABC):
    """Strategy interface implemented by each supported document format."""

    supported_extensions: ClassVar[tuple[str, ...]] = ()

    @property
    def page_count(self) -> int:
        """Source page count when the format has pages, otherwise 0.

        A value of 0 tells the chunker to derive the count from the parsed
        segments instead.
        """
        return 0

    @abstractmethod
    def parse(self, file_path: Path) -> list[ParsedSegment]:
        """Extract normalized, non-empty segments from ``file_path``."""
        raise NotImplementedError
