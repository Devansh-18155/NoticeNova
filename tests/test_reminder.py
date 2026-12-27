"""Unit tests for Phase 5 .ics reminder generation and Hindi/English UI."""

from datetime import date, datetime, timezone
import io
from pathlib import Path

from pypdf import PdfReader
from streamlit.testing.v1 import AppTest

from src.reminder import (
    build_ics_reminder,
    build_pdf_reminder,
    build_plain_summary_report,
    extract_notice_date_item,
    suggest_deadline,
    suggest_deadline_date,
)
from src.verify import VerifiedItem


def test_suggest_deadline_date_prefers_verified_deadline():
    items = [
        VerifiedItem(
            label="Notice Date",
            value="01-01-2027",
            source_line="Date: 01-01-2027",
            status="verified",
            is_verified=True,
            display_badge=None,
            reason="ok",
            is_deadline=False,
        ),
        VerifiedItem(
            label="Due Date",
            value="15-01-2027",
            source_line="Due Date: 15-01-2027",
            status="verified",
            is_verified=True,
            display_badge=None,
            reason="ok",
            is_deadline=True,
        ),
    ]
    assert suggest_deadline_date(items) == date(2027, 1, 15)


def test_suggest_deadline_date_returns_none_when_no_parseable_dates():
    items = [
        VerifiedItem(
            label="Due Date",
            value="Not found",
            source_line="Not found",
            status="not_found",
            is_verified=False,
            display_badge=None,
            reason="missing",
            is_deadline=True,
        )
    ]
    assert suggest_deadline_date(items) is None


def test_build_ics_reminder_valid_rfc5545_structure():
    ics = build_ics_reminder(
        deadline_date=date(2027, 1, 15),
        title="GST Notice: Pay fee, check portal; urgent",
        description="Pay Rs. 2,450\nCheck Ward 12 office",
        uid="test-uid@noticesaathi",
        created_at=datetime(2026, 12, 26, 10, 0, 0, tzinfo=timezone.utc),
    )

    assert "\r\n" in ics
    lines = ics.split("\r\n")
    assert lines[0] == "BEGIN:VCALENDAR"
    assert "VERSION:2.0" in lines
    assert "UID:test-uid@noticesaathi" in lines
    assert "DTSTAMP:20261226T100000Z" in lines
    assert "DTSTART;VALUE=DATE:20270115" in lines
    assert "DTEND;VALUE=DATE:20270116" in lines
    assert r"SUMMARY:GST Notice: Pay fee\, check portal\; urgent" in lines
    assert any("Not legal or tax advice" in line for line in lines)
    assert "BEGIN:VALARM" in lines
    assert "TRIGGER:-P1D" in lines
    assert "END:VCALENDAR" in lines


def test_build_ics_reminder_supports_hindi_text():
    ics = build_ics_reminder(
        deadline_date=date(2027, 2, 10),
        title="जीएसटी नोटिस अंतिम तारीख",
        description="कृपया मूल दस्तावेज़ जांचें।",
    )
    assert "जीएसटी नोटिस अंतिम तारीख" in ics
    assert isinstance(ics.encode("utf-8"), bytes)


def test_app_switches_between_english_and_hindi():
    app_path = Path(__file__).resolve().parent.parent / "app.py"
    at = AppTest.from_file(app_path, default_timeout=15).run()
    assert not at.exception
    assert any("at the speed of clarity" in md.value for md in at.markdown)

    at.radio[0].set_value("Hindi (हिन्दी)").run()
    assert not at.exception
    assert any("हर नोटिस बिल्कुल साफ शब्दों में" in md.value for md in at.markdown)


def test_suggest_deadline_does_not_misclassify_notice_date_and_calculates_relative_days():
    notice_date_item = VerifiedItem(
        label="Notice Date",
        value="26/08/2020",
        source_line="Dated: 26/08/2020",
        status="verified",
        is_verified=True,
        display_badge=None,
        reason="ok",
        # Even if mistakenly marked is_deadline=True, Notice Date must not be treated as due date
        is_deadline=True,
    )
    # Without relative window -> no deadline suggested
    no_window = suggest_deadline([notice_date_item], summary="Notice received.")
    assert no_window.suggested_date is None
    assert no_window.source == "none"

    # With 'within 15 days' -> 26/08/2020 + 15 days = 10/09/2020
    with_window = suggest_deadline(
        [notice_date_item],
        summary="Please act within 15 days from the notice date.",
        today=date(2026, 12, 26),
    )
    assert with_window.source == "calculated_from_notice_date"
    assert with_window.days_window == 15
    assert with_window.base_date == date(2020, 8, 26)
    assert with_window.suggested_date == date(2020, 9, 10)
    assert with_window.is_past is True
    assert with_window.days_overdue > 2000

    # Future calculated date is not marked past
    future_window = suggest_deadline(
        [notice_date_item],
        summary="Please act within 15 days from the notice date.",
        today=date(2020, 9, 1),
    )
    assert future_window.is_past is False
    assert future_window.days_overdue == 0

    # Hindi relative window without start date
    rel_only = suggest_deadline([], action_steps=["15 दिनों के भीतर जवाब दें।"])
    assert rel_only.source == "relative_no_start_date"
    assert rel_only.days_window == 15
    assert rel_only.suggested_date is None


def test_build_pdf_reminder_creates_readable_pdf():
    pdf_bytes = build_pdf_reminder(
        deadline_date=date(2020, 9, 10),
        title="NoticeSaathi: GST Notice",
        document_type="GST Notice",
        summary="File your pending GSTR-3B return within 15 days.",
        action_steps=["Log in to the GST portal.", "File GSTR-3B and pay late fee."],
        dates=[
            VerifiedItem(
                label="Notice Date",
                value="26/08/2020",
                source_line="Dated: 26/08/2020",
                status="verified",
                is_verified=True,
                display_badge=None,
                reason="ok",
                is_deadline=False,
            )
        ],
        amounts=[],
    )
    assert pdf_bytes.startswith(b"%PDF-")
    reader = PdfReader(io.BytesIO(pdf_bytes))
    assert len(reader.pages) >= 1
    extracted = "\n".join((p.extract_text() or "") for p in reader.pages)
    assert "10-09-2020" in extracted
    assert "GST Notice" in extracted
    assert "File GSTR-3B" in extracted
    assert "Not specified in notice" in extracted
    assert "Unverified" in extracted


def test_build_pdf_reminder_handles_hindi_text():
    pdf_bytes = build_pdf_reminder(
        deadline_date=date(2027, 2, 10),
        title="जीएसटी नोटिस रिमाइंडर",
        document_type="GST Notice",
        summary="कृपया 15 दिनों के भीतर रिटर्न दाखिल करें।",
        action_steps=["पोर्टल पर लॉगिन करें।"],
    )
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 500


def test_build_plain_summary_report_masks_sensitive_data():
    notice_item = extract_notice_date_item(
        [
            VerifiedItem(
                label="Notice Date",
                value="26/08/2020",
                source_line="Dated: 26/08/2020",
                status="verified",
                is_verified=True,
                display_badge=None,
                reason="ok",
                is_deadline=False,
            )
        ]
    )
    assert notice_item is not None and notice_item.value == "26/08/2020"

    report_text = build_plain_summary_report(
        document_type="GST Notice",
        verification_label="Manual verification required",
        summary="File GSTR-3B for PAN ABCDE1234F.",
        action_steps=["Log in and file within 15 days."],
        notice_date_text=notice_item.value,
        response_period_text="15 days",
        calculated_deadline_text="10/09/2020",
        amounts=[],
    )
    assert "Notice date: 26/08/2020" in report_text
    assert "Stated response period: 15 days" in report_text
    assert "Deadline / Calculated date: 10/09/2020" in report_text
    assert "[MASKED PAN]" in report_text
    assert "ABCDE1234F" not in report_text
    assert "Not specified in notice" in report_text
