"""Unit tests for Phase 2 text extraction in src/extract.py."""

import io

from pdf2image.exceptions import PDFInfoNotInstalledError
from PIL import Image
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
import pytest
import pytesseract

from src.extract import (
    extract_text,
    normalize_extracted_text,
    render_pdf_page_image,
    transform_preview_image,
)


def _escape_pdf_text(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _make_digital_pdf(pages_lines: list[list[str]]) -> bytes:
    """Create a valid in-memory PDF containing selectable Helvetica text on each page."""
    writer = PdfWriter()
    for lines in pages_lines:
        page = writer.add_blank_page(width=595, height=842)
        font_dict = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        font_ref = writer._add_object(font_dict)
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})}
        )

        if lines:
            commands = ["BT", "/F1 12 Tf", "50 780 Td"]
            for idx, line in enumerate(lines):
                if idx > 0:
                    commands.append("0 -18 Td")
                commands.append(f"({_escape_pdf_text(line)}) Tj")
            commands.append("ET")
            stream_data = "\n".join(commands).encode("latin-1")
        else:
            stream_data = b""

        stream = DecodedStreamObject()
        stream.set_data(stream_data)
        page[NameObject("/Contents")] = writer._add_object(stream)

    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 20), color="white").save(buf, format="PNG")
    return buf.getvalue()


def test_normalize_extracted_text_preserves_lines_and_collapses_blank_runs():
    raw = "Line 1  \r\n\r\n\r\nLine 2\rLine 3   \n\n"
    assert normalize_extracted_text(raw) == "Line 1\n\nLine 2\nLine 3"


def test_extract_digital_pdf_uses_pypdf():
    pdf_bytes = _make_digital_pdf(
        [
            [
                "GST NOTICE - FORM DRC-01",
                "Tax Amount Payable: Rs. 4,500",
                "Due Date: 15-01-2027",
            ]
        ]
    )
    result = extract_text("pdf", pdf_bytes)
    assert result.method == "pypdf"
    assert result.ocr_lang_used is None
    assert result.warnings == []
    assert "GST NOTICE - FORM DRC-01" in result.text
    assert "Rs. 4,500" in result.text
    assert "15-01-2027" in result.text


def test_extract_image_runs_ocr_with_eng_and_hin(monkeypatch):
    seen_langs = []

    def fake_image_to_string(image, lang="eng"):
        seen_langs.append(lang)
        return "Electricity Bill\nAmount Due: Rs. 1,280\nDue Date: 10-01-2027"

    monkeypatch.setattr(pytesseract, "image_to_string", fake_image_to_string)

    result = extract_text("image", _make_png_bytes())
    assert seen_langs == ["eng+hin"]
    assert result.method == "ocr_image"
    assert result.ocr_lang_used == "eng+hin"
    assert result.warnings == []
    assert "Amount Due: Rs. 1,280" in result.text


def test_extract_image_falls_back_to_eng_when_hin_missing(monkeypatch):
    def fake_image_to_string(image, lang="eng"):
        if lang == "eng+hin":
            raise pytesseract.TesseractError(1, "Error opening data file hin.traineddata")
        return "Shop Licence Renewal\nFee: Rs. 500"

    monkeypatch.setattr(pytesseract, "image_to_string", fake_image_to_string)

    result = extract_text("image", _make_png_bytes())
    assert result.method == "ocr_image"
    assert result.ocr_lang_used == "eng"
    assert "Fee: Rs. 500" in result.text
    assert any("hin" in w.lower() for w in result.warnings)


def test_extract_image_handles_missing_tesseract_gracefully(monkeypatch):
    def fake_image_to_string(image, lang="eng"):
        raise pytesseract.TesseractNotFoundError()

    monkeypatch.setattr(pytesseract, "image_to_string", fake_image_to_string)

    result = extract_text("image", _make_png_bytes())
    assert result.text == ""
    assert result.method == "ocr_image"
    assert result.ocr_lang_used is None
    assert any("tesseract ocr is not installed" in w.lower() for w in result.warnings)


def test_extract_scanned_pdf_falls_back_to_pdf2image_and_ocr(monkeypatch):
    # Blank page simulates a scanned image-only PDF with zero digital text
    scanned_pdf = _make_digital_pdf([[]])
    rendered = [Image.new("RGB", (50, 50), color="white")]

    monkeypatch.setattr("src.extract.convert_from_bytes", lambda *args, **kwargs: rendered)
    monkeypatch.setattr(
        pytesseract,
        "image_to_string",
        lambda img, lang="eng": "Scanned Notice Line 1\nTotal Demand: Rs. 2,000",
    )

    result = extract_text("pdf", scanned_pdf)
    assert result.method == "ocr_pdf"
    assert result.ocr_lang_used == "eng+hin"
    assert "Total Demand: Rs. 2,000" in result.text


def test_extract_mixed_pdf_combines_pypdf_and_ocr(monkeypatch):
    mixed_pdf = _make_digital_pdf(
        [
            ["Digital Page 1: Municipal Shop Licence Notice for ABC Store"],
            [],
        ]
    )
    rendered = [
        Image.new("RGB", (50, 50), color="white"),
        Image.new("RGB", (50, 50), color="white"),
    ]

    monkeypatch.setattr("src.extract.convert_from_bytes", lambda *args, **kwargs: rendered)
    monkeypatch.setattr(
        pytesseract,
        "image_to_string",
        lambda img, lang="eng": "OCR Page 2: Renewal Due 20-02-2027",
    )

    result = extract_text("pdf", mixed_pdf)
    assert result.method == "pypdf+ocr_pdf"
    assert "Digital Page 1" in result.page_texts[0]
    assert "OCR Page 2" in result.page_texts[1]


def test_extract_scanned_pdf_handles_missing_poppler_gracefully(monkeypatch):
    scanned_pdf = _make_digital_pdf([[]])

    def raise_no_poppler(*args, **kwargs):
        raise PDFInfoNotInstalledError("Unable to get page count. Is poppler installed?")

    monkeypatch.setattr("src.extract.convert_from_bytes", raise_no_poppler)

    result = extract_text("pdf", scanned_pdf)
    assert result.text == ""
    assert any("poppler" in w.lower() for w in result.warnings)


def test_extract_rejects_unknown_file_type():
    with pytest.raises(ValueError, match="Unsupported file_type"):
        extract_text("docx", b"123")


def test_transform_preview_image_rotates_90_degrees():
    buf = io.BytesIO()
    Image.new("RGB", (80, 40), color="white").save(buf, format="PNG")
    rotated_bytes = transform_preview_image(buf.getvalue(), rotation_deg=90)
    with Image.open(io.BytesIO(rotated_bytes)) as rotated_img:
        assert rotated_img.size == (40, 80)


def test_render_pdf_page_image_handles_poppler_presence_and_missing(monkeypatch):
    pdf_bytes = _make_digital_pdf([["Page 1"]])

    def raise_no_poppler(*args, **kwargs):
        raise PDFInfoNotInstalledError("missing")

    monkeypatch.setattr("src.extract.convert_from_bytes", raise_no_poppler)
    assert render_pdf_page_image(pdf_bytes, page_number=1) is None

    monkeypatch.setattr(
        "src.extract.convert_from_bytes",
        lambda *args, **kwargs: [Image.new("RGB", (60, 80), color="white")],
    )
    png_bytes = render_pdf_page_image(pdf_bytes, page_number=1)
    assert png_bytes is not None
    assert png_bytes.startswith(b"\x89PNG")
