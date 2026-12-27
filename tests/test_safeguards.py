"""Unit tests for image quality check, PII masking, and usage limits."""

from datetime import date, timedelta
import io

from PIL import Image, ImageDraw, ImageFilter

from src.extract import check_image_quality, mask_sensitive_data
from src.llm import DailyUsageTracker, get_usage_limits


def _to_png_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_check_image_quality_accepts_sharp_bright_document():
    img = Image.new("L", (600, 400), 240)
    draw = ImageDraw.Draw(img)
    for row in range(10):
        draw.text((30, 30 + row * 28), "GST NOTICE DATED 26/08/2020 AMOUNT RS 2450", fill=10)

    result = check_image_quality(_to_png_bytes(img))
    assert result.is_ok is True
    assert result.is_too_dark is False
    assert result.is_blurry is False


def test_check_image_quality_flags_blurry_photo():
    img = Image.new("L", (600, 400), 240)
    draw = ImageDraw.Draw(img)
    for row in range(10):
        draw.text((30, 30 + row * 28), "GST NOTICE DATED 26/08/2020", fill=10)
    blurry = img.filter(ImageFilter.GaussianBlur(radius=3))

    result = check_image_quality(_to_png_bytes(blurry))
    assert result.is_ok is False
    assert result.is_blurry is True
    assert "blurry" in result.issues


def test_check_image_quality_flags_dark_photo():
    dark = Image.new("L", (300, 200), 20)
    result = check_image_quality(_to_png_bytes(dark))
    assert result.is_ok is False
    assert result.is_too_dark is True
    assert "too_dark" in result.issues


def test_mask_sensitive_data_masks_gstin_pan_aadhaar_and_account_but_keeps_dates():
    sample = (
        "GSTIN: 27ABCDE1234F1Z5\n"
        "Notice Date: 26/08/2020\n"
        "Amount: Rs. 2,450\n"
        "PAN: ABCDE1234F\n"
        "Aadhaar: 2345 6789 0123\n"
        "Account No: 123456789012"
    )
    res = mask_sensitive_data(sample)
    assert "[MASKED GSTIN]" in res.masked_text
    assert "[MASKED PAN]" in res.masked_text
    assert "[MASKED AADHAAR]" in res.masked_text
    assert "[MASKED ACCOUNT]" in res.masked_text
    assert "27ABCDE1234F1Z5" not in res.masked_text
    assert "ABCDE1234F\n" not in res.masked_text
    assert "2345 6789 0123" not in res.masked_text
    assert "123456789012" not in res.masked_text
    # Date and amount must remain intact
    assert "26/08/2020" in res.masked_text
    assert "Rs. 2,450" in res.masked_text
    assert set(res.detected_types) == {"GSTIN", "PAN", "Aadhaar", "Account Number"}


def test_daily_usage_tracker_enforces_cap_and_resets_next_day():
    tracker = DailyUsageTracker(max_daily=2)
    day1 = date(2026, 12, 26)
    day2 = day1 + timedelta(days=1)

    assert tracker.can_consume(day1) is True
    assert tracker.consume(day1) is True
    assert tracker.consume(day1) is True
    assert tracker.can_consume(day1) is False
    assert tracker.consume(day1) is False
    assert tracker.status(day1) == (2, 2)

    # Next day resets counter
    assert tracker.can_consume(day2) is True
    assert tracker.consume(day2) is True
    assert tracker.status(day2) == (1, 2)


def test_get_usage_limits_reads_env_and_handles_invalid_values(monkeypatch):
    monkeypatch.setenv("MAX_SESSION_REQUESTS", "5")
    monkeypatch.setenv("MAX_DAILY_REQUESTS", "50")
    assert get_usage_limits() == (5, 50)

    monkeypatch.setenv("MAX_SESSION_REQUESTS", "not-a-number")
    monkeypatch.setenv("MAX_DAILY_REQUESTS", "-3")
    session_lim, daily_lim = get_usage_limits()
    assert session_lim == 10
    assert daily_lim == 100
