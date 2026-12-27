"""Unit tests for Phase 1 upload validation in src/extract.py."""

import io

from PIL import Image
from pypdf import PdfWriter

from src.extract import MAX_FILE_SIZE_BYTES, validate_upload


def _make_image_bytes(image_format: str) -> bytes:
    """Create a small valid in-memory image in JPEG or PNG format."""
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20), color="white").save(buffer, format=image_format)
    return buffer.getvalue()


def _make_pdf_bytes(num_pages: int) -> bytes:
    """Create a valid in-memory PDF with the requested number of blank pages."""
    writer = PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=200, height=200)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def test_accepts_valid_png():
    result = validate_upload("bill.png", _make_image_bytes("PNG"))
    assert result.is_valid is True
    assert result.file_type == "image"
    assert result.page_count == 1
    assert result.error_message is None


def test_accepts_valid_jpg_uppercase_extension():
    result = validate_upload("NOTICE.JPG", _make_image_bytes("JPEG"))
    assert result.is_valid is True
    assert result.file_type == "image"
    assert result.page_count == 1


def test_accepts_valid_three_page_pdf():
    result = validate_upload("gst_notice.pdf", _make_pdf_bytes(3))
    assert result.is_valid is True
    assert result.file_type == "pdf"
    assert result.page_count == 3


def test_rejects_pdf_over_three_pages():
    result = validate_upload("long_notice.pdf", _make_pdf_bytes(4))
    assert result.is_valid is False
    assert "3 pages" in (result.error_message or "")


def test_rejects_empty_file():
    result = validate_upload("empty.pdf", b"")
    assert result.is_valid is False
    assert "empty" in (result.error_message or "").lower()


def test_rejects_unsupported_extension():
    result = validate_upload("notes.txt", b"hello")
    assert result.is_valid is False
    assert "unsupported" in (result.error_message or "").lower()


def test_rejects_file_over_five_mb():
    oversized = b"x" * (MAX_FILE_SIZE_BYTES + 1)
    result = validate_upload("huge.png", oversized)
    assert result.is_valid is False
    assert "5 MB" in (result.error_message or "")


def test_rejects_corrupted_image_bytes():
    result = validate_upload("fake.png", b"not actually a png")
    assert result.is_valid is False
    assert result.error_message is not None


def test_rejects_corrupted_pdf_bytes():
    result = validate_upload("fake.pdf", b"%PDF-corrupted")
    assert result.is_valid is False
    assert result.error_message is not None


def test_rejects_wrong_image_format_disguised_as_png():
    # GIF bytes saved with a .png extension should be rejected
    buffer = io.BytesIO()
    Image.new("RGB", (10, 10), color="blue").save(buffer, format="GIF")
    result = validate_upload("disguised.png", buffer.getvalue())
    assert result.is_valid is False
    assert "JPG and PNG" in (result.error_message or "")
