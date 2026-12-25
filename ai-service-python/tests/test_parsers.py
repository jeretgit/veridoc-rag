"""Unit tests for parser strategies, the factory, and chunker integration."""

from pathlib import Path

import pytest
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt

from app.parsers import get_parser
from app.parsers.docx_parser import DocxParser
from app.parsers.pdf_parser import PdfParser
from app.parsers.text_markdown_parser import TextMarkdownParser
from app.services.pdf_chunker import chunk_document


# --------------------------------------------------------------------------
# Factory dispatch
# --------------------------------------------------------------------------

@pytest.mark.parametrize(
    ("filename", "expected_type"),
    [
        ("report.pdf", PdfParser),
        ("report.PDF", PdfParser),
        ("notes.docx", DocxParser),
        ("notes.DOCX", DocxParser),
        ("README.md", TextMarkdownParser),
        ("notes.txt", TextMarkdownParser),
    ],
)
def test_get_parser_dispatches_by_extension_case_insensitively(
    tmp_path: Path, filename: str, expected_type: type
):
    assert isinstance(get_parser(tmp_path / filename), expected_type)


def test_get_parser_rejects_unsupported_extension(tmp_path: Path):
    with pytest.raises(ValueError, match="Unsupported document format"):
        get_parser(tmp_path / "spreadsheet.xlsx")


# --------------------------------------------------------------------------
# PDF
# --------------------------------------------------------------------------

def test_pdf_parser_preserves_1based_page_numbers(make_pdf_file):
    pdf = make_pdf_file(["PAGE ONE CONTENT", "PAGE TWO CONTENT"])

    segments = PdfParser().parse(pdf)

    assert [segment.page_number for segment in segments] == [1, 2]
    assert "PAGE ONE" in segments[0].text.upper()
    assert "PAGE TWO" in segments[1].text.upper()


# --------------------------------------------------------------------------
# DOCX
# --------------------------------------------------------------------------

def _write_docx(path: Path) -> None:
    document = Document()
    document.add_heading("Overview", level=1)
    document.add_paragraph("Before table.")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Key"
    table.cell(0, 1).text = "Value"
    document.add_paragraph("After table.")
    document.add_paragraph("   ")
    document.save(path)


def test_docx_parser_extracts_paragraphs_and_tables_in_order(tmp_path: Path):
    path = tmp_path / "sample.docx"
    _write_docx(path)

    segments = DocxParser().parse(path)

    assert len(segments) == 1
    assert segments[0].page_number == 1
    text = segments[0].text
    assert "Overview" in text
    assert "Key | Value" in text
    assert text.index("Before table.") < text.index("Key | Value")
    assert text.index("Key | Value") < text.index("After table.")


def test_docx_parser_starts_a_new_segment_at_each_heading(tmp_path: Path):
    path = tmp_path / "headings.docx"
    document = Document()
    document.add_heading("First", level=1)
    document.add_paragraph("Body one")
    document.add_heading("Second", level=2)
    document.add_paragraph("Body two")
    document.save(path)

    segments = DocxParser().parse(path)

    assert [segment.page_number for segment in segments] == [1, 2]
    assert "First" in segments[0].text
    assert "Second" in segments[1].text


def test_docx_parser_splits_long_content_into_sequential_segments(tmp_path: Path):
    path = tmp_path / "long.docx"
    document = Document()
    document.add_paragraph("A" * 2600)
    document.save(path)

    segments = DocxParser().parse(path)

    assert len(segments) >= 2
    assert [segment.page_number for segment in segments] == list(
        range(1, len(segments) + 1)
    )


def test_docx_parser_handles_formatted_body_paragraph_without_outline_level(
    tmp_path: Path,
):
    path = tmp_path / "formatted.docx"
    document = Document()
    paragraph = document.add_paragraph("Centered body paragraph")
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(12)
    document.save(path)

    segments = DocxParser().parse(path)

    assert len(segments) == 1
    assert segments[0].page_number == 1
    assert "Centered body paragraph" in segments[0].text


# --------------------------------------------------------------------------
# Markdown and plain text
# --------------------------------------------------------------------------

def test_markdown_parser_splits_at_h1_and_h2(tmp_path: Path):
    path = tmp_path / "guide.md"
    path.write_text(
        "# Intro\n\nIntro text.\n\n## Details\n\nMore detail.\n",
        encoding="utf-8",
    )

    segments = TextMarkdownParser().parse(path)

    assert [segment.page_number for segment in segments] == [1, 2]
    assert segments[0].text.startswith("# Intro")
    assert segments[1].text.startswith("## Details")


def test_markdown_parser_keeps_preamble_as_first_segment(tmp_path: Path):
    path = tmp_path / "preamble.md"
    path.write_text("Preamble\n\n# Section\nBody\n", encoding="utf-8")

    segments = TextMarkdownParser().parse(path)

    assert [segment.page_number for segment in segments] == [1, 2]
    assert segments[0].text == "Preamble"
    assert segments[1].text.startswith("# Section")


def test_markdown_without_headings_is_a_single_segment(tmp_path: Path):
    path = tmp_path / "plain.md"
    path.write_text("Just text.\n\nMore text.", encoding="utf-8")

    segments = TextMarkdownParser().parse(path)

    assert len(segments) == 1
    assert segments[0].page_number == 1


def test_markdown_parser_uses_gb18030_fallback(tmp_path: Path):
    path = tmp_path / "chinese.md"
    path.write_bytes("# 标题\n\n中文内容。".encode("gb18030"))

    segments = TextMarkdownParser().parse(path)

    assert len(segments) == 1
    assert "中文内容" in segments[0].text


def test_txt_parser_uses_gb18030_fallback(tmp_path: Path):
    path = tmp_path / "chinese.txt"
    path.write_bytes("中文内容，用于编码测试。".encode("gb18030"))

    segments = TextMarkdownParser().parse(path)

    assert len(segments) == 1
    assert "中文内容" in segments[0].text


def test_txt_parser_strips_utf8_bom(tmp_path: Path):
    path = tmp_path / "bom.txt"
    path.write_bytes("\ufeffHello".encode("utf-8"))

    segments = TextMarkdownParser().parse(path)

    assert segments[0].text == "Hello"


def test_txt_parser_splits_long_text_into_sequential_segments(tmp_path: Path):
    path = tmp_path / "long.txt"
    path.write_text("第一段。\n\n" + "长" * 2600, encoding="utf-8")

    segments = TextMarkdownParser().parse(path)

    assert len(segments) >= 2
    assert [segment.page_number for segment in segments] == list(
        range(1, len(segments) + 1)
    )


# --------------------------------------------------------------------------
# Chunker integration
# --------------------------------------------------------------------------

def test_chunk_document_uses_text_parser(tmp_path: Path):
    path = tmp_path / "note.txt"
    path.write_text("hello world", encoding="utf-8")

    result = chunk_document(path, chunk_size=600, chunk_overlap=100)

    assert result.page_count == 1
    assert result.chunk_count == 1
    assert result.chunks[0].page_number == 1
    assert result.chunks[0].content == "hello world"
