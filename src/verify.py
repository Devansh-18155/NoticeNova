"""Cross-check AI-extracted dates and amounts against separately extracted text (Phase 4)."""

from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
import re
import sqlite3
from typing import Optional

from src.schema import NOT_FOUND, AmountEntry, DateEntry, NoticeExplanation

PLEASE_CHECK_ORIGINAL = "Please check the original"

_MONTH_MAP = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}

_MONTH_NAMES_PATTERN = "|".join(sorted(_MONTH_MAP.keys(), key=len, reverse=True))

# Numeric dates: DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY, DD-MM-YY (allowing OCR spaces around separators)
_DMY_NUMERIC_RE = re.compile(r"\b(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{2,4})\b")
# ISO dates: YYYY-MM-DD or YYYY/MM/DD
_YMD_NUMERIC_RE = re.compile(r"\b(\d{4})\s*[-/]\s*(\d{1,2})\s*[-/]\s*(\d{1,2})\b")
# Text month first or day first: "15 Jan 2027", "15th January, 2027"
_DMY_TEXT_RE = re.compile(
    rf"\b(\d{{1,2}})(?:st|nd|rd|th)?[\s,.-]+({_MONTH_NAMES_PATTERN})[\s,.-]+(\d{{2,4}})\b",
    re.IGNORECASE,
)
# Month first: "Jan 15, 2027"
_MDY_TEXT_RE = re.compile(
    rf"\b({_MONTH_NAMES_PATTERN})[\s.-]+(\d{{1,2}})(?:st|nd|rd|th)?[\s,.-]+(\d{{2,4}})\b",
    re.IGNORECASE,
)

# Standalone numeric amounts, avoiding numbers inside hyphen/slash dates like 15-01-2027
_AMOUNT_NUMBER_RE = re.compile(r"(?<![\d/-])(?<!\d\.)\d[\d,]*(?:\.\d+)?(?![\d.]|[/-]\d)")


@dataclass(frozen=True)
class VerifiedItem:
    """Verification outcome for a single date or amount item."""

    label: str
    value: str
    source_line: str
    status: str  # "verified", "mismatch", or "not_found"
    is_verified: bool
    display_badge: Optional[str]
    reason: str
    is_deadline: bool = False


@dataclass(frozen=True)
class VerificationReport:
    """Verification results across all dates and amounts in an explanation."""

    dates: list[VerifiedItem]
    amounts: list[VerifiedItem]

    @property
    def has_mismatches(self) -> bool:
        return any(item.status == "mismatch" for item in (*self.dates, *self.amounts))

    @property
    def verified_count(self) -> int:
        return sum(1 for item in (*self.dates, *self.amounts) if item.status == "verified")

    @property
    def mismatch_count(self) -> int:
        return sum(1 for item in (*self.dates, *self.amounts) if item.status == "mismatch")


def _normalize_whitespace(text: str) -> str:
    """Collapse internal whitespace and lowercase text for comparison."""
    return " ".join(text.lower().split())


def _normalize_year(raw_year: int) -> int:
    """Convert 2-digit years (e.g., 27) into 4-digit years (2027)."""
    if raw_year < 100:
        return 2000 + raw_year
    return raw_year


def _safe_date(year: int, month: int, day: int) -> Optional[date]:
    """Return a valid date or None if components are out of calendar bounds."""
    try:
        return date(_normalize_year(year), month, day)
    except ValueError:
        return None


def extract_calendar_dates(text: str) -> set[date]:
    """Extract normalized calendar date objects from free text."""
    found: set[date] = set()

    for match in _YMD_NUMERIC_RE.finditer(text):
        y, m, d = int(match.group(1)), int(match.group(2)), int(match.group(3))
        parsed = _safe_date(y, m, d)
        if parsed:
            found.add(parsed)

    for match in _DMY_NUMERIC_RE.finditer(text):
        first, second, third = int(match.group(1)), int(match.group(2)), int(match.group(3))
        # Skip matches that look like YYYY-MM-DD (already handled above)
        if first >= 1000:
            continue
        parsed = _safe_date(third, second, first)
        if parsed:
            found.add(parsed)

    for match in _DMY_TEXT_RE.finditer(text):
        d = int(match.group(1))
        m = _MONTH_MAP[match.group(2).lower()]
        y = int(match.group(3))
        parsed = _safe_date(y, m, d)
        if parsed:
            found.add(parsed)

    for match in _MDY_TEXT_RE.finditer(text):
        m = _MONTH_MAP[match.group(1).lower()]
        d = int(match.group(2))
        y = int(match.group(3))
        parsed = _safe_date(y, m, d)
        if parsed:
            found.add(parsed)

    return found


def extract_decimal_amounts(text: str) -> set[Decimal]:
    """Extract normalized numeric Decimal values from text, ignoring date segments."""
    found: set[Decimal] = set()
    for match in _AMOUNT_NUMBER_RE.finditer(text):
        raw_num = match.group(0).replace(",", "")
        try:
            # Normalize trailing zeros (e.g. 2450.00 -> 2450) for numeric equality
            found.add(Decimal(raw_num).normalize())
        except InvalidOperation:
            continue
    return found


def _is_not_found(value: str) -> bool:
    return not value or value.strip().lower() == NOT_FOUND.lower()


_ROW_SEGMENT_SPLIT_RE = re.compile(
    r"\s{2,}|(?=\b(?:Notice\s+Date|Due\s+Date|Bill\s+Date|Issue\s+Date|Letter\s+Date|Date|Dated|"
    r"Total\s+Amount|Amount\s+Payable|Amount|Fee|Tax|Penalty)\s*:)",
    re.IGNORECASE,
)


def refine_source_line(value: str, source_line: str) -> str:
    """Isolate the matching field segment when unrelated fields share one horizontal row."""
    if _is_not_found(source_line) or _is_not_found(value):
        return source_line
    norm_val = _normalize_whitespace(value)
    segments = [seg.strip(" |-\t") for seg in _ROW_SEGMENT_SPLIT_RE.split(source_line) if seg.strip()]
    for seg in segments:
        if norm_val in _normalize_whitespace(seg):
            return seg
    return source_line


def verify_date_entry(entry: DateEntry, extracted_text: str) -> VerifiedItem:
    """Verify a DateEntry against the separately extracted document text."""
    clean_source_line = refine_source_line(entry.value, entry.source_line)
    if _is_not_found(entry.value):
        return VerifiedItem(
            label=entry.label,
            value=entry.value,
            source_line=clean_source_line,
            status="not_found",
            is_verified=False,
            display_badge=None,
            reason="No date found in the document.",
            is_deadline=entry.is_deadline,
        )

    if not extracted_text or not extracted_text.strip():
        return VerifiedItem(
            label=entry.label,
            value=entry.value,
            source_line=clean_source_line,
            status="mismatch",
            is_verified=False,
            display_badge=PLEASE_CHECK_ORIGINAL,
            reason="No separately extracted text available to cross-check.",
            is_deadline=entry.is_deadline,
        )

    norm_text = _normalize_whitespace(extracted_text)
    norm_value = _normalize_whitespace(entry.value)
    if norm_value in norm_text:
        return VerifiedItem(
            label=entry.label,
            value=entry.value,
            source_line=clean_source_line,
            status="verified",
            is_verified=True,
            display_badge=None,
            reason="Matched in extracted text.",
            is_deadline=entry.is_deadline,
        )

    ai_dates = extract_calendar_dates(entry.value)
    text_dates = extract_calendar_dates(extracted_text)
    if ai_dates and (ai_dates & text_dates):
        return VerifiedItem(
            label=entry.label,
            value=entry.value,
            source_line=clean_source_line,
            status="verified",
            is_verified=True,
            display_badge=None,
            reason="Calendar date matched extracted text.",
            is_deadline=entry.is_deadline,
        )

    return VerifiedItem(
        label=entry.label,
        value=entry.value,
        source_line=clean_source_line,
        status="mismatch",
        is_verified=False,
        display_badge=PLEASE_CHECK_ORIGINAL,
        reason="Date did not match separately extracted text.",
        is_deadline=entry.is_deadline,
    )


def verify_amount_entry(entry: AmountEntry, extracted_text: str) -> VerifiedItem:
    """Verify an AmountEntry against the separately extracted document text."""
    if _is_not_found(entry.value):
        return VerifiedItem(
            label=entry.label,
            value=entry.value,
            source_line=entry.source_line,
            status="not_found",
            is_verified=False,
            display_badge=None,
            reason="No amount found in the document.",
        )

    if not extracted_text or not extracted_text.strip():
        return VerifiedItem(
            label=entry.label,
            value=entry.value,
            source_line=entry.source_line,
            status="mismatch",
            is_verified=False,
            display_badge=PLEASE_CHECK_ORIGINAL,
            reason="No separately extracted text available to cross-check.",
        )

    ai_amounts = extract_decimal_amounts(entry.value)
    text_amounts = extract_decimal_amounts(extracted_text)
    if ai_amounts and (ai_amounts <= text_amounts):
        return VerifiedItem(
            label=entry.label,
            value=entry.value,
            source_line=entry.source_line,
            status="verified",
            is_verified=True,
            display_badge=None,
            reason="Amount matched extracted text.",
        )

    # Fallback for non-numeric or exact phrasing (only when no numeric mismatch occurred)
    if not ai_amounts:
        norm_text = _normalize_whitespace(extracted_text)
        norm_value = _normalize_whitespace(entry.value)
        if norm_value in norm_text:
            return VerifiedItem(
                label=entry.label,
                value=entry.value,
                source_line=entry.source_line,
                status="verified",
                is_verified=True,
                display_badge=None,
                reason="Matched in extracted text.",
            )

    return VerifiedItem(
        label=entry.label,
        value=entry.value,
        source_line=entry.source_line,
        status="mismatch",
        is_verified=False,
        display_badge=PLEASE_CHECK_ORIGINAL,
        reason="Amount did not match separately extracted text.",
    )


def _deduplicate_dates(items: list[VerifiedItem]) -> list[VerifiedItem]:
    """Keep each calendar date / value at most once, preferring deadlines and verified entries."""
    best_by_key: dict[object, tuple[int, VerifiedItem]] = {}
    for idx, item in enumerate(items):
        if item.status == "not_found":
            key: object = ("not_found", idx)
        else:
            parsed = sorted(extract_calendar_dates(item.value))
            key = parsed[0] if parsed else _normalize_whitespace(item.value)

        if key not in best_by_key:
            best_by_key[key] = (idx, item)
        else:
            prev_idx, prev_item = best_by_key[key]
            prev_score = (prev_item.is_deadline, prev_item.status == "verified")
            curr_score = (item.is_deadline, item.status == "verified")
            if curr_score > prev_score:
                best_by_key[key] = (prev_idx, item)

    return [item for _, item in sorted(best_by_key.values(), key=lambda pair: pair[0])]


def _deduplicate_amounts(items: list[VerifiedItem]) -> list[VerifiedItem]:
    """Remove duplicate amount entries that share the same normalized label and value."""
    best_by_key: dict[object, tuple[int, VerifiedItem]] = {}
    for idx, item in enumerate(items):
        if item.status == "not_found":
            key: object = ("not_found", _normalize_whitespace(item.label))
        else:
            nums = tuple(sorted(extract_decimal_amounts(item.value)))
            key = (_normalize_whitespace(item.label), nums or _normalize_whitespace(item.value))

        if key not in best_by_key:
            best_by_key[key] = (idx, item)
        else:
            prev_idx, prev_item = best_by_key[key]
            if (item.status == "verified") and (prev_item.status != "verified"):
                best_by_key[key] = (prev_idx, item)

    return [item for _, item in sorted(best_by_key.values(), key=lambda pair: pair[0])]


def verify_explanation(explanation: NoticeExplanation, extracted_text: str) -> VerificationReport:
    """Verify all extracted dates and amounts in a NoticeExplanation against extracted_text."""
    verified_dates = _deduplicate_dates([verify_date_entry(item, extracted_text) for item in explanation.dates])
    verified_amounts = _deduplicate_amounts([verify_amount_entry(item, extracted_text) for item in explanation.amounts])
    return VerificationReport(dates=verified_dates, amounts=verified_amounts)


def get_overall_verification_status(
    report: Optional[VerificationReport],
    extracted_text: str,
) -> str:
    """Return actual overall status: 'extraction_issue', 'ready', 'manual_review', or 'verified'."""
    if not extracted_text or not extracted_text.strip():
        return "extraction_issue"
    if report is None:
        return "ready"
    if report.has_mismatches:
        return "manual_review"
    return "verified"


@dataclass(frozen=True)
class FieldStatusSummary:
    """Field-by-field extraction and verification status for top-level clarity."""

    extraction_status: str  # "verified" or "partial_verification"
    document_classification: str  # "extracted" or "not_found"
    notice_date: str  # "matched", "needs_check", or "not_found"
    response_deadline: str  # "matched", "needs_confirmation", or "not_found"
    amount: str  # "matched", "needs_check", or "not_found"


def build_field_status_summary(
    explanation: NoticeExplanation,
    report: VerificationReport,
    extracted_text: str,
    notice_date_item: Optional[VerifiedItem],
    deadline_source: str,
) -> FieldStatusSummary:
    """Compute clear field-level verification statuses instead of a single blanket error badge."""
    doc_cls = "extracted" if explanation.document_type != NOT_FOUND else "not_found"

    if notice_date_item is None or notice_date_item.status == "not_found":
        notice_status = "not_found"
    elif notice_date_item.status == "verified":
        notice_status = "matched"
    else:
        notice_status = "needs_check"

    if deadline_source == "explicit":
        explicit_items = [d for d in report.dates if d.is_deadline and d.status == "verified"]
        deadline_status = "matched" if explicit_items else "needs_confirmation"
    elif deadline_source in {"calculated_from_notice_date", "relative_no_start_date"}:
        deadline_status = "needs_confirmation"
    else:
        deadline_status = "not_found"

    visible_amounts = [a for a in report.amounts if a.status != "not_found"]
    if not visible_amounts:
        amount_status = "not_found"
    elif any(a.status == "mismatch" for a in visible_amounts):
        amount_status = "needs_check"
    else:
        amount_status = "matched"

    has_local_text = bool(extracted_text and extracted_text.strip())
    all_clear = (
        has_local_text
        and not report.has_mismatches
        and deadline_status != "needs_confirmation"
    )
    overall = "verified" if all_clear else "partial_verification"

    return FieldStatusSummary(
        extraction_status=overall,
        document_classification=doc_cls,
        notice_date=notice_status,
        response_deadline=deadline_status,
        amount=amount_status,
    )


DEFAULT_FEEDBACK_DB = Path(".noticesaathi_feedback.db")
ALLOWED_FEEDBACK_CHOICES = {
    "correct",
    "wrong",
    "incorrect_summary",
    "wrong_date",
    "incorrect_action_steps",
    "missing_information",
}


def record_feedback(choice: str, document_type: str, db_path: Path = DEFAULT_FEEDBACK_DB) -> None:
    """Persist anonymous feedback (choice and document type only) in SQLite."""
    normalized_choice = choice.strip().lower()
    if normalized_choice not in ALLOWED_FEEDBACK_CHOICES:
        raise ValueError(f"Invalid feedback choice: {choice}")
    clean_doc_type = (document_type or NOT_FOUND).strip() or NOT_FOUND

    with sqlite3.connect(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_utc TEXT NOT NULL,
                document_type TEXT NOT NULL,
                choice TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "INSERT INTO feedback (created_utc, document_type, choice) VALUES (?, ?, ?)",
            (datetime.now(timezone.utc).isoformat(), clean_doc_type, normalized_choice),
        )


def get_feedback_counts(db_path: Path = DEFAULT_FEEDBACK_DB) -> dict[str, int]:
    """Return total ('correct', 'wrong') counts from the local feedback database."""
    if not db_path.exists():
        return {"correct": 0, "wrong": 0}
    with sqlite3.connect(db_path) as conn:
        rows = conn.execute(
            "SELECT choice, COUNT(*) FROM feedback GROUP BY choice"
        ).fetchall()
    counts = {"correct": 0, "wrong": 0}
    for choice, total in rows:
        if choice == "correct":
            counts["correct"] += int(total)
        elif choice in ALLOWED_FEEDBACK_CHOICES:
            counts["wrong"] += int(total)
    return counts
