"""File validation and text extraction helpers for NoticeSaathi.

Phase 1: in-memory upload validation (type, size, and PDF page limit).
Phase 2: in-memory text extraction via pypdf (digital PDFs) and
Tesseract OCR / pdf2image (images and scanned PDFs), supporting English + Hindi.
"""

from dataclasses import dataclass, field
import io
import os
from pathlib import Path
import re
import shutil
from typing import Optional

from pdf2image import convert_from_bytes
from pdf2image.exceptions import PDFInfoNotInstalledError, PDFPageCountError, PDFSyntaxError
from PIL import Image, ImageFilter, ImageOps, ImageStat, UnidentifiedImageError
from pypdf import PdfReader
from pypdf.errors import PdfReadError
import pytesseract

MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_PDF_PAGES = 3
MIN_DIGITAL_CHARS_PER_PAGE = 30
DARK_BRIGHTNESS_THRESHOLD = 55.0
BLUR_VARIANCE_THRESHOLD = 150.0
DEFAULT_OCR_LANG = "eng+hin"
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}
ALLOWED_PDF_EXTENSIONS = {".pdf"}
ALLOWED_EXTENSIONS = ALLOWED_IMAGE_EXTENSIONS | ALLOWED_PDF_EXTENSIONS

_LAPLACIAN_KERNEL = ImageFilter.Kernel((3, 3), (0, 1, 0, 1, -4, 1, 0, 1, 0), scale=1, offset=128)
_GSTIN_RE = re.compile(r"\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b", re.IGNORECASE)
_GSTIN_KEYWORD_RE = re.compile(
    r"(\bGSTIN(?:\s*No\.?)?\s*[:#\-]?\s*)(?!\d{2}X{4,})([A-Z0-9]{15})\b",
    re.IGNORECASE,
)
_PAN_RE = re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b")
_AADHAAR_RE = re.compile(r"(?<![\d/-])([2-9]\d{3}(?:[\s-]\d{4}[\s-]\d{4}|\d{8}))(?![\d/-])")
_ACCOUNT_RE = re.compile(
    r"(\b(?:a/c|acct|account(?:\s*no\.?)?|bank\s*a/c|खाता(?:\s*सं(?:ख्या)?)?)\s*[:#\-]?\s*)"
    r"(\d[\d\s-]{7,18}\d)",
    re.IGNORECASE,
)

_WINDOWS_TESSERACT_PATHS = (
    Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
    Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
)


@dataclass(frozen=True)
class ValidationResult:
    """Result of validating an uploaded notice or bill."""

    is_valid: bool
    error_message: Optional[str] = None
    error_code: Optional[str] = None
    file_type: Optional[str] = None  # "image" or "pdf"
    page_count: int = 0
    size_bytes: int = 0


@dataclass(frozen=True)
class ExtractionResult:
    """Result of extracting text from an uploaded document in memory."""

    text: str
    page_texts: list[str]
    method: str  # "pypdf", "ocr_image", "ocr_pdf", or "pypdf+ocr_pdf"
    ocr_lang_used: Optional[str] = None
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class ImageQualityResult:
    """Result of checking whether a photo is too dark or blurry."""

    is_ok: bool
    is_too_dark: bool
    is_blurry: bool
    brightness: float
    sharpness: float
    issues: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class MaskingResult:
    """Result of masking Aadhaar, PAN, and bank account numbers in extracted text."""

    masked_text: str
    detected_types: list[str] = field(default_factory=list)


def validate_upload(filename: str, file_bytes: bytes) -> ValidationResult:
    """Validate an uploaded file in memory without saving or logging its contents.

    Checks:
    - File is non-empty
    - Extension is JPG, JPEG, PNG, or PDF
    - File size is at most 5 MB
    - Image is a valid JPEG/PNG or PDF is readable, unencrypted, and at most 3 pages
    """
    size_bytes = len(file_bytes)
    if size_bytes == 0:
        return ValidationResult(
            is_valid=False,
            error_message="The uploaded file is empty. Please upload a valid JPG, PNG, or PDF.",
            error_code="empty_file",
            size_bytes=0,
        )

    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        return ValidationResult(
            is_valid=False,
            error_message="Unsupported file type. Please upload a JPG, PNG, or PDF file.",
            error_code="unsupported_type",
            size_bytes=size_bytes,
        )

    if size_bytes > MAX_FILE_SIZE_BYTES:
        size_mb = size_bytes / (1024 * 1024)
        return ValidationResult(
            is_valid=False,
            error_message=f"File is too large ({size_mb:.2f} MB). Maximum allowed size is 5 MB.",
            error_code="file_too_large",
            size_bytes=size_bytes,
        )

    if extension in ALLOWED_PDF_EXTENSIONS:
        return _validate_pdf(file_bytes, size_bytes)

    return _validate_image(file_bytes, size_bytes)


def _validate_pdf(file_bytes: bytes, size_bytes: int) -> ValidationResult:
    """Validate that a PDF is readable, unlocked, and has at most MAX_PDF_PAGES pages."""
    try:
        reader = PdfReader(io.BytesIO(file_bytes))
        if reader.is_encrypted:
            return ValidationResult(
                is_valid=False,
                error_message="This PDF is password-protected. Please upload an unlocked PDF.",
                error_code="pdf_encrypted",
                size_bytes=size_bytes,
            )
        page_count = len(reader.pages)
    except (PdfReadError, Exception):
        return ValidationResult(
            is_valid=False,
            error_message="Could not read this PDF file. Please check that it is not damaged.",
            error_code="pdf_corrupted",
            size_bytes=size_bytes,
        )

    if page_count == 0:
        return ValidationResult(
            is_valid=False,
            error_message="This PDF has no pages. Please upload a valid document.",
            error_code="pdf_empty",
            size_bytes=size_bytes,
        )

    if page_count > MAX_PDF_PAGES:
        return ValidationResult(
            is_valid=False,
            error_message=f"This PDF has {page_count} pages. Maximum allowed is {MAX_PDF_PAGES} pages.",
            error_code="pdf_too_many_pages",
            size_bytes=size_bytes,
        )

    return ValidationResult(
        is_valid=True,
        file_type="pdf",
        page_count=page_count,
        size_bytes=size_bytes,
    )


def _validate_image(file_bytes: bytes, size_bytes: int) -> ValidationResult:
    """Validate that image bytes decode cleanly as JPEG or PNG."""
    try:
        with Image.open(io.BytesIO(file_bytes)) as img:
            img.verify()
            image_format = img.format
    except (UnidentifiedImageError, OSError, Exception):
        return ValidationResult(
            is_valid=False,
            error_message="Could not read this image. Please upload a valid JPG or PNG file.",
            error_code="image_corrupted",
            size_bytes=size_bytes,
        )

    if image_format not in {"JPEG", "PNG"}:
        return ValidationResult(
            is_valid=False,
            error_message="Invalid image format. Only JPG and PNG images are supported.",
            error_code="image_wrong_format",
            size_bytes=size_bytes,
        )

    return ValidationResult(
        is_valid=True,
        file_type="image",
        page_count=1,
        size_bytes=size_bytes,
    )


def normalize_extracted_text(text: str) -> str:
    """Normalize line endings and strip leading/trailing blank space while keeping lines intact."""
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").replace("\r", "\n").splitlines()]
    # Collapse runs of multiple blank lines into a single blank line
    cleaned_lines: list[str] = []
    previous_blank = False
    for line in lines:
        is_blank = line.strip() == ""
        if is_blank and previous_blank:
            continue
        cleaned_lines.append(line)
        previous_blank = is_blank
    return "\n".join(cleaned_lines).strip()


def _configure_tesseract() -> None:
    """Point pytesseract at TESSERACT_CMD or standard Windows install path if not on PATH."""
    configured_cmd = os.getenv("TESSERACT_CMD", "").strip()
    if configured_cmd:
        pytesseract.pytesseract.tesseract_cmd = configured_cmd
        return

    if shutil.which("tesseract") is not None:
        return

    for candidate in _WINDOWS_TESSERACT_PATHS:
        if candidate.exists():
            pytesseract.pytesseract.tesseract_cmd = str(candidate)
            return


def _get_poppler_path() -> Optional[str]:
    """Return optional Poppler bin folder from POPPLER_PATH if configured."""
    poppler_path = os.getenv("POPPLER_PATH", "").strip()
    return poppler_path or None


def _has_meaningful_text(text: str) -> bool:
    """Return True if extracted text has enough non-whitespace characters to be usable."""
    non_whitespace = "".join(text.split())
    return len(non_whitespace) >= MIN_DIGITAL_CHARS_PER_PAGE


def _dedupe_preserve_order(items: list[str]) -> list[str]:
    """Remove duplicate strings while keeping their original order."""
    return list(dict.fromkeys(items))


def _ocr_image(image: Image.Image, lang: str = DEFAULT_OCR_LANG) -> tuple[str, Optional[str], list[str]]:
    """Run Tesseract OCR on a PIL Image in memory, falling back to English if Hindi pack is missing."""
    _configure_tesseract()
    # Fix phone camera EXIF rotation so sideways photos are read upright
    prepared = ImageOps.exif_transpose(image)
    if prepared.mode not in ("RGB", "L"):
        prepared = prepared.convert("RGB")

    try:
        raw_text = pytesseract.image_to_string(prepared, lang=lang)
        return normalize_extracted_text(raw_text), lang, []
    except pytesseract.TesseractNotFoundError:
        return (
            "",
            None,
            [
                "Tesseract OCR is not installed or not on PATH. "
                "Install Tesseract OCR (with English and Hindi language data) to extract text from images and scanned PDFs."
            ],
        )
    except pytesseract.TesseractError as exc:
        if lang != "eng" and "hin" in lang.lower():
            try:
                raw_text = pytesseract.image_to_string(prepared, lang="eng")
                return (
                    normalize_extracted_text(raw_text),
                    "eng",
                    ["Hindi OCR language pack ('hin') was not found; fell back to English OCR ('eng')."],
                )
            except pytesseract.TesseractError as fallback_exc:
                return "", None, [f"OCR could not read this page: {fallback_exc}"]
        return "", None, [f"OCR could not read this page: {exc}"]


def extract_text(file_type: str, file_bytes: bytes, lang: str = DEFAULT_OCR_LANG) -> ExtractionResult:
    """Extract text in memory from a validated image or PDF.

    - Images: runs Tesseract OCR (English + Hindi by default).
    - PDFs: extracts digital text with pypdf per page, and falls back to pdf2image + Tesseract OCR
      for any page that appears scanned or image-only.
    """
    if file_type == "image":
        try:
            with Image.open(io.BytesIO(file_bytes)) as img:
                text, used_lang, warnings = _ocr_image(img, lang=lang)
        except (UnidentifiedImageError, OSError):
            return ExtractionResult(
                text="",
                page_texts=[],
                method="ocr_image",
                ocr_lang_used=None,
                warnings=["Could not open this image for text extraction."],
            )
        return ExtractionResult(
            text=text,
            page_texts=[text] if text else [],
            method="ocr_image",
            ocr_lang_used=used_lang,
            warnings=warnings,
        )

    if file_type == "pdf":
        return _extract_from_pdf(file_bytes, lang=lang)

    raise ValueError(f"Unsupported file_type for extraction: {file_type}")


def _extract_from_pdf(file_bytes: bytes, lang: str) -> ExtractionResult:
    """Extract text from a PDF using pypdf first, with per-page OCR fallback for scanned pages."""
    try:
        reader = PdfReader(io.BytesIO(file_bytes))
        digital_pages = [normalize_extracted_text(page.extract_text() or "") for page in reader.pages]
    except (PdfReadError, OSError, Exception):
        return ExtractionResult(
            text="",
            page_texts=[],
            method="pypdf",
            ocr_lang_used=None,
            warnings=["Could not read this PDF during text extraction. Please check that it is unlocked and undamaged."],
        )

    if all(_has_meaningful_text(page_text) for page_text in digital_pages):
        combined = normalize_extracted_text("\n\n".join(digital_pages))
        return ExtractionResult(
            text=combined,
            page_texts=digital_pages,
            method="pypdf",
            ocr_lang_used=None,
            warnings=[],
        )

    warnings: list[str] = []
    try:
        rendered_pages = convert_from_bytes(
            file_bytes,
            dpi=200,
            poppler_path=_get_poppler_path(),
        )
    except (PDFInfoNotInstalledError, PDFPageCountError, PDFSyntaxError, OSError):
        combined_partial = normalize_extracted_text("\n\n".join(p for p in digital_pages if p))
        warnings.append(
            "Poppler is not installed or not on PATH, so scanned PDF pages could not be converted for OCR."
        )
        return ExtractionResult(
            text=combined_partial,
            page_texts=digital_pages,
            method="pypdf",
            ocr_lang_used=None,
            warnings=warnings,
        )

    final_pages: list[str] = []
    used_pypdf = False
    used_ocr = False
    ocr_lang_used: Optional[str] = None

    try:
        for idx, digital_text in enumerate(digital_pages):
            if _has_meaningful_text(digital_text):
                final_pages.append(digital_text)
                used_pypdf = True
            elif idx < len(rendered_pages):
                ocr_text, page_lang, page_warnings = _ocr_image(rendered_pages[idx], lang=lang)
                final_pages.append(ocr_text)
                used_ocr = True
                if page_lang is not None:
                    ocr_lang_used = page_lang
                warnings.extend(page_warnings)
            else:
                final_pages.append(digital_text)
    finally:
        for page_img in rendered_pages:
            page_img.close()

    if used_pypdf and used_ocr:
        method = "pypdf+ocr_pdf"
    elif used_ocr:
        method = "ocr_pdf"
    else:
        method = "pypdf"

    combined = normalize_extracted_text("\n\n".join(p for p in final_pages if p))
    return ExtractionResult(
        text=combined,
        page_texts=final_pages,
        method=method,
        ocr_lang_used=ocr_lang_used,
        warnings=_dedupe_preserve_order(warnings),
    )


def check_image_quality(file_bytes: bytes) -> ImageQualityResult:
    """Check whether an uploaded photo is too dark or blurry using Pillow statistics."""
    try:
        with Image.open(io.BytesIO(file_bytes)) as img:
            gray = ImageOps.exif_transpose(img).convert("L")
            gray.thumbnail((1000, 1000))
            brightness = float(ImageStat.Stat(gray).mean[0])
            laplacian = gray.filter(_LAPLACIAN_KERNEL)
            sharpness = float(ImageStat.Stat(laplacian).var[0])
    except (UnidentifiedImageError, OSError, Exception):
        return ImageQualityResult(
            is_ok=False,
            is_too_dark=False,
            is_blurry=True,
            brightness=0.0,
            sharpness=0.0,
            issues=["unreadable"],
        )

    is_too_dark = brightness < DARK_BRIGHTNESS_THRESHOLD
    is_blurry = sharpness < BLUR_VARIANCE_THRESHOLD
    issues: list[str] = []
    if is_too_dark:
        issues.append("too_dark")
    if is_blurry:
        issues.append("blurry")

    return ImageQualityResult(
        is_ok=not issues,
        is_too_dark=is_too_dark,
        is_blurry=is_blurry,
        brightness=round(brightness, 1),
        sharpness=round(sharpness, 1),
        issues=issues,
    )


def mask_sensitive_data(text: str) -> MaskingResult:
    """Detect and mask GSTIN, PAN, Aadhaar, and bank account numbers in extracted text."""
    if not text:
        return MaskingResult(masked_text="", detected_types=[])

    detected: list[str] = []
    masked = text

    masked, gstin_count = _GSTIN_RE.subn("[MASKED GSTIN]", masked)
    masked, gstin_kw_count = _GSTIN_KEYWORD_RE.subn(r"\1[MASKED GSTIN]", masked)
    if (gstin_count + gstin_kw_count) > 0:
        detected.append("GSTIN")

    masked, pan_count = _PAN_RE.subn("[MASKED PAN]", masked)
    if pan_count > 0:
        detected.append("PAN")

    masked, aadhaar_count = _AADHAAR_RE.subn("[MASKED AADHAAR]", masked)
    if aadhaar_count > 0:
        detected.append("Aadhaar")

    masked, account_count = _ACCOUNT_RE.subn(r"\1[MASKED ACCOUNT]", masked)
    if account_count > 0:
        detected.append("Account Number")

    return MaskingResult(masked_text=masked, detected_types=detected)


def render_pdf_page_image(file_bytes: bytes, page_number: int = 1, dpi: int = 150) -> Optional[bytes]:
    """Render a single PDF page to PNG bytes in memory, or return None if Poppler is missing."""
    try:
        pages = convert_from_bytes(
            file_bytes,
            dpi=dpi,
            first_page=page_number,
            last_page=page_number,
            poppler_path=_get_poppler_path(),
        )
    except (PDFInfoNotInstalledError, PDFPageCountError, PDFSyntaxError, OSError):
        return None

    if not pages:
        return None

    try:
        buf = io.BytesIO()
        pages[0].save(buf, format="PNG")
        return buf.getvalue()
    finally:
        for page_img in pages:
            page_img.close()


def transform_preview_image(image_bytes: bytes, rotation_deg: int = 0) -> bytes:
    """Apply EXIF orientation and clockwise rotation in memory, returning PNG bytes."""
    normalized_rot = rotation_deg % 360
    with Image.open(io.BytesIO(image_bytes)) as img:
        prepared = ImageOps.exif_transpose(img)
        if prepared.mode not in ("RGB", "RGBA", "L"):
            prepared = prepared.convert("RGB")
        if normalized_rot:
            prepared = prepared.rotate(-normalized_rot, expand=True)
        buf = io.BytesIO()
        prepared.save(buf, format="PNG")
        return buf.getvalue()
