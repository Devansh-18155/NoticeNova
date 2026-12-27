"""Calendar (.ics) and PDF reminder builders for NoticeSaathi (Phase 5 & 6)."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import re
from typing import Optional
import uuid

from fpdf import FPDF

from src.extract import mask_sensitive_data
from src.verify import VerifiedItem, extract_calendar_dates

_ISSUE_DATE_LABEL_RE = re.compile(
    r"\b(notice\s*date|issue\s*date|letter\s*date|bill\s*date|dated|date\s*of\s*issue)\b"
    r"|नोटिस\s*(की\s*)?(तारीख|तिथि)|जारी\s*(की\s*)?(तारीख|तिथि)|दिनांक",
    re.IGNORECASE,
)
_DEADLINE_LABEL_RE = re.compile(
    r"\b(due|deadline|last\s*date|reply\s*by|pay\s*by|expiry|valid\s*upto)\b"
    r"|अंतिम\s*(तारीख|तिथि)|आखिरी\s*(तारीख|तिथि)|देय\s*तिथि",
    re.IGNORECASE,
)
_RELATIVE_DAYS_RE = re.compile(
    r"(?:within|in)\s+(\d{1,3})\s*(?:working\s+|calendar\s+)?days?\b"
    r"|\b(\d{1,3})\s*(?:working\s+|calendar\s+)?days?\s*(?:from|of|to\s+reply|to\s+respond|to\s+pay)\b"
    r"|(\d{1,3})\s*दिनों?\s*(?:के\s*भीतर|के\s*अंदर|में)",
    re.IGNORECASE,
)

_UNICODE_FONT_CANDIDATES = (
    Path(r"C:\Windows\Fonts\Nirmala.ttc"),
    Path("/usr/share/fonts/truetype/lohit-devanagari/Lohit-Devanagari.ttf"),
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    Path(r"C:\Windows\Fonts\arial.ttf"),
)


@dataclass(frozen=True)
class DeadlineSuggestion:
    """Suggested reminder date together with how it was determined."""

    suggested_date: Optional[date]
    source: str  # "explicit", "calculated_from_notice_date", "relative_no_start_date", or "none"
    days_window: Optional[int] = None
    base_date: Optional[date] = None
    is_past: bool = False
    days_overdue: int = 0


def _escape_ics_text(text: str) -> str:
    """Escape characters that have special meaning in RFC 5545 text fields."""
    cleaned = text.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = cleaned.replace("\\", "\\\\")
    cleaned = cleaned.replace(";", r"\;")
    cleaned = cleaned.replace(",", r"\,")
    cleaned = cleaned.replace("\n", r"\n")
    return cleaned


def _is_issue_date_label(label: str) -> bool:
    """Return True if label describes an issue/notice date rather than a due date."""
    return bool(_ISSUE_DATE_LABEL_RE.search(label)) and not bool(_DEADLINE_LABEL_RE.search(label))


def extract_relative_deadline_days(texts: list[str]) -> Optional[int]:
    """Extract a relative action window like 'within 15 days' from document text/summary."""
    for chunk in texts:
        if not chunk:
            continue
        match = _RELATIVE_DAYS_RE.search(chunk)
        if not match:
            continue
        raw_num = next((g for g in match.groups() if g is not None), None)
        if raw_num is not None:
            days = int(raw_num)
            if 1 <= days <= 365:
                return days
    return None


def suggest_deadline(
    dates: list[VerifiedItem],
    summary: str = "",
    action_steps: Optional[list[str]] = None,
    extracted_text: str = "",
    today: Optional[date] = None,
) -> DeadlineSuggestion:
    """Determine the best reminder deadline without misclassifying a Notice Date as a deadline.

    Priority:
    1. Explicit deadline date (is_deadline=True and not a Notice/Issue Date label).
    2. Notice/Issue Date + relative window (e.g. 'within 15 days' -> notice_date + 15 days).
    3. Relative window found without a start date -> None with relative_no_start_date source.
    4. No deadline found -> None.
    """
    ref_today = today or date.today()
    explicit_candidates = [
        item
        for item in dates
        if item.is_deadline and not _is_issue_date_label(item.label)
    ]
    explicit_candidates.sort(key=lambda item: item.status != "verified")
    for item in explicit_candidates:
        parsed_dates = sorted(extract_calendar_dates(item.value))
        if parsed_dates:
            target = parsed_dates[0]
            overdue = max(0, (ref_today - target).days)
            return DeadlineSuggestion(
                suggested_date=target,
                source="explicit",
                is_past=(target < ref_today),
                days_overdue=overdue,
            )

    search_texts = [summary, *(action_steps or []), *(item.source_line for item in dates), extracted_text]
    days_window = extract_relative_deadline_days(search_texts)
    if days_window is not None:
        base_candidates = sorted(
            dates,
            key=lambda item: (not _is_issue_date_label(item.label), item.status != "verified"),
        )
        for item in base_candidates:
            parsed_dates = sorted(extract_calendar_dates(item.value))
            if parsed_dates:
                base_date = parsed_dates[0]
                target = base_date + timedelta(days=days_window)
                overdue = max(0, (ref_today - target).days)
                return DeadlineSuggestion(
                    suggested_date=target,
                    source="calculated_from_notice_date",
                    days_window=days_window,
                    base_date=base_date,
                    is_past=(target < ref_today),
                    days_overdue=overdue,
                )
        return DeadlineSuggestion(
            suggested_date=None,
            source="relative_no_start_date",
            days_window=days_window,
        )

    return DeadlineSuggestion(suggested_date=None, source="none")


def suggest_deadline_date(dates: list[VerifiedItem]) -> Optional[date]:
    """Return the suggested explicit deadline date from VerifiedItems, or None."""
    return suggest_deadline(dates).suggested_date


def _configure_pdf_font(pdf: FPDF) -> tuple[str, bool]:
    """Configure a Unicode system font if available, else fall back to built-in Helvetica."""
    for candidate in _UNICODE_FONT_CANDIDATES:
        if candidate.exists():
            try:
                pdf.add_font("NoticeFont", "", str(candidate))
                return "NoticeFont", True
            except Exception:
                continue
    return "Helvetica", False


def _pdf_text(text: str, unicode_ready: bool) -> str:
    """Ensure text renders safely even when falling back to core Latin-1 Helvetica."""
    cleaned = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if unicode_ready:
        return cleaned
    return cleaned.encode("latin-1", "replace").decode("latin-1")


def build_pdf_reminder(
    deadline_date: Optional[date],
    title: str,
    document_type: str = "",
    summary: str = "",
    action_steps: Optional[list[str]] = None,
    dates: Optional[list[VerifiedItem]] = None,
    amounts: Optional[list[VerifiedItem]] = None,
    verification_note: str = "Unverified — please check the original notice",
) -> bytes:
    """Build a clean, printable in-memory PDF summary with verification status and masked PII."""
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=16)
    pdf.add_page()

    font_name, unicode_ready = _configure_pdf_font(pdf)

    def write_heading(heading_text: str) -> None:
        pdf.ln(3)
        pdf.set_font(font_name, size=11)
        pdf.set_text_color(40, 40, 45)
        pdf.cell(0, 7, _pdf_text(heading_text.upper(), unicode_ready), new_x="LMARGIN", new_y="NEXT")
        pdf.set_draw_color(210, 210, 215)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
        pdf.ln(2)

    def write_body(body_text: str, size: int = 10, color: tuple[int, int, int] = (30, 30, 35)) -> None:
        safe_text = mask_sensitive_data(body_text).masked_text
        pdf.set_font(font_name, size=size)
        pdf.set_text_color(*color)
        pdf.multi_cell(0, 6, _pdf_text(safe_text, unicode_ready), new_x="LMARGIN", new_y="NEXT")

    # Header
    clean_title = mask_sensitive_data(title.strip() or "NoticeSaathi Notice Summary").masked_text
    pdf.set_font(font_name, size=16)
    pdf.set_text_color(18, 18, 20)
    pdf.multi_cell(0, 8, _pdf_text(clean_title, unicode_ready), new_x="LMARGIN", new_y="NEXT")

    pdf.set_font(font_name, size=10)
    pdf.set_text_color(90, 90, 100)
    meta_parts: list[str] = []
    if deadline_date is not None:
        meta_parts.append(f"Deadline: {deadline_date.strftime('%d-%m-%Y')}")
    if document_type and document_type != "Not found":
        meta_parts.append(f"Document Type: {document_type}")
    if verification_note:
        meta_parts.append(f"Status: {verification_note}")
    if meta_parts:
        pdf.multi_cell(0, 6, _pdf_text("  |  ".join(meta_parts), unicode_ready), new_x="LMARGIN", new_y="NEXT")

    # Summary
    if summary and summary != "Not found":
        write_heading("Summary")
        write_body(summary)

    # Action checklist
    if action_steps:
        write_heading("Action Steps")
        for idx, step in enumerate(action_steps, start=1):
            write_body(f"{idx}. {step}")
            pdf.ln(1)

    # Key Dates
    visible_dates = [d for d in (dates or []) if d.status != "not_found"]
    if visible_dates:
        write_heading("Key Dates")
        for d in visible_dates:
            status_note = "Verified" if d.status == "verified" else "Please check the original"
            write_body(f"- {d.label}: {d.value} ({status_note})")
            write_body(f"  Original line: {d.source_line}", size=9, color=(100, 100, 110))

    # Amounts
    visible_amounts = [a for a in (amounts or []) if a.status != "not_found"]
    write_heading("Amounts")
    if visible_amounts:
        for a in visible_amounts:
            status_note = "Verified" if a.status == "verified" else "Please check the original"
            write_body(f"- {a.label}: {a.value} ({status_note})")
            write_body(f"  Original line: {a.source_line}", size=9, color=(100, 100, 110))
    else:
        write_body("Not specified in notice")

    # Safety disclaimer
    pdf.ln(6)
    write_body(
        "Reminder generated in memory by NoticeSaathi. Always verify dates and amounts against your original notice. "
        "This is not legal or tax advice.",
        size=8,
        color=(110, 110, 120),
    )

    return bytes(pdf.output())


def extract_notice_date_item(dates: list[VerifiedItem]) -> Optional[VerifiedItem]:
    """Return the first non-deadline / issue-date item from VerifiedItems if present."""
    for item in dates:
        if item.status != "not_found" and _is_issue_date_label(item.label):
            return item
    for item in dates:
        if item.status != "not_found" and not item.is_deadline:
            return item
    return None


def build_plain_summary_report(
    document_type: str,
    verification_label: str,
    summary: str,
    action_steps: Optional[list[str]] = None,
    notice_date_text: str = "Not found",
    response_period_text: str = "Not specified",
    calculated_deadline_text: str = "Not specified",
    amounts: Optional[list[VerifiedItem]] = None,
) -> str:
    """Build a masked, shareable plain-text summary for Copy or Share actions."""
    lines = [
        f"NoticeSaathi Summary — {document_type}",
        f"Status: {verification_label}",
        "",
        "Summary:",
        summary,
        "",
        "Deadlines & Dates:",
        f"- Notice date: {notice_date_text}",
        f"- Stated response period: {response_period_text}",
        f"- Deadline / Calculated date: {calculated_deadline_text}",
    ]

    if action_steps:
        lines.extend(["", "Action Checklist:"])
        for idx, step in enumerate(action_steps, start=1):
            lines.append(f"{idx}. {step}")

    visible_amounts = [a for a in (amounts or []) if a.status != "not_found"]
    lines.extend(["", "Amounts:"])
    if visible_amounts:
        for amt in visible_amounts:
            lines.append(f"- {amt.label}: {amt.value}")
    else:
        lines.append("- Not specified in notice")

    lines.extend(
        [
            "",
            "Note: Always verify dates and amounts against your original notice. Not legal or tax advice.",
        ]
    )
    return mask_sensitive_data("\n".join(lines)).masked_text


def build_ics_reminder(
    deadline_date: date,
    title: str,
    description: str = "",
    uid: Optional[str] = None,
    created_at: Optional[datetime] = None,
) -> str:
    """Build an RFC 5545 iCalendar (.ics) all-day reminder for a confirmed deadline."""
    clean_title = title.strip() or "NoticeSaathi Deadline Reminder"
    timestamp = (created_at or datetime.now(timezone.utc)).astimezone(timezone.utc)
    dtstamp = timestamp.strftime("%Y%m%dT%H%M%SZ")
    event_uid = uid or f"{uuid.uuid4()}@noticesaathi"

    start_str = deadline_date.strftime("%Y%m%d")
    end_str = (deadline_date + timedelta(days=1)).strftime("%Y%m%d")

    note_parts = []
    if description.strip():
        note_parts.append(description.strip())
    note_parts.append("Please check the original document before taking action. Not legal or tax advice.")
    full_description = "\n\n".join(note_parts)

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//NoticeSaathi//Deadline Reminder//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:{event_uid}",
        f"DTSTAMP:{dtstamp}",
        f"DTSTART;VALUE=DATE:{start_str}",
        f"DTEND;VALUE=DATE:{end_str}",
        f"SUMMARY:{_escape_ics_text(clean_title)}",
        f"DESCRIPTION:{_escape_ics_text(full_description)}",
        "BEGIN:VALARM",
        "TRIGGER:-P1D",
        "ACTION:DISPLAY",
        f"DESCRIPTION:{_escape_ics_text(f'Tomorrow: {clean_title}')}",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
    ]
    return "\r\n".join(lines)
