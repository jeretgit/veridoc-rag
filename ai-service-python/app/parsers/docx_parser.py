"""DOCX parser strategy backed by python-docx."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

from docx import Document as load_document
from docx.document import Document as DocxDocument
from docx.oxml.ns import qn
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph

from .base import DocumentParser, ParsedSegment
from .text_utils import split_long_text

MAX_SEGMENT_CHARS = 2500


class DocxParser(DocumentParser):
    """Extract paragraphs and tables in document order, then segment them."""

    supported_extensions = (".docx",)

    def parse(self, file_path: Path) -> list[ParsedSegment]:
        docx_path = Path(file_path)
        if not docx_path.exists():
            raise FileNotFoundError(f"DOCX not found: {docx_path}")

        document = load_document(str(docx_path))
        blocks: list[tuple[str, bool]] = []

        for block in _iter_blocks(document):
            if isinstance(block, Paragraph):
                text = block.text.strip()
                if text:
                    blocks.append((text, _is_heading(block)))
            else:
                text = _table_text(block)
                if text:
                    blocks.append((text, False))

        return [
            ParsedSegment(page_number=index, text=text)
            for index, text in enumerate(_segment_blocks(blocks), start=1)
        ]


def _iter_blocks(document: DocxDocument) -> Iterator[Paragraph | Table]:
    """Yield body paragraphs and tables in their original document order."""
    for child in document.element.body.iterchildren():
        if isinstance(child, CT_P):
            yield Paragraph(child, document)
        elif isinstance(child, CT_Tbl):
            yield Table(child, document)


def _is_heading(paragraph: Paragraph) -> bool:
    style = paragraph.style
    name = (style.name or "").strip().lower() if style is not None else ""
    if name.startswith("heading") or name.startswith("title"):
        return True

    # Localized Word styles may not be named "Heading N"; the outline level
    # still marks the paragraph as a heading. Look it up through the XML tree:
    # python-docx's CT_PPr has no typed ``outlineLvl`` attribute.
    p_pr = paragraph._p.pPr
    outline_lvl = p_pr.find(qn("w:outlineLvl")) if p_pr is not None else None
    if outline_lvl is None:
        return False

    val = outline_lvl.get(qn("w:val"))
    try:
        return val is not None and int(val) < 9
    except ValueError:
        return False


def _table_text(table: Table) -> str:
    """Flatten table cells row by row, keeping the table's reading order."""
    rows: list[str] = []
    for row in table.rows:
        cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
        if cells:
            rows.append(" | ".join(cells))
    return "\n".join(rows)


def _segment_blocks(
    blocks: list[tuple[str, bool]],
    max_chars: int = MAX_SEGMENT_CHARS,
) -> list[str]:
    """Start a new segment at each heading or when the size budget is reached."""
    segments: list[str] = []
    buffer: list[str] = []
    length = 0

    def flush() -> None:
        nonlocal length
        text = "\n\n".join(buffer).strip()
        if text:
            segments.extend(split_long_text(text, max_chars))
        buffer.clear()
        length = 0

    for text, is_heading in blocks:
        if not text:
            continue
        if is_heading and buffer:
            flush()
        if buffer and length + len(text) + 2 > max_chars:
            flush()
        buffer.append(text)
        length += len(text) + 2

    flush()
    return segments
