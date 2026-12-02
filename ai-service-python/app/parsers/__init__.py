"""Document parser strategies and extension-based factory."""

from .base import DocumentParser, ParsedSegment
from .factory import get_parser

__all__ = ["DocumentParser", "ParsedSegment", "get_parser"]
