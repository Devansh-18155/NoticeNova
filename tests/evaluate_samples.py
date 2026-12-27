"""Compare NoticeSaathi extraction/AI results against samples/expected_results.csv.

Usage:
  python -m tests.evaluate_samples          # offline extraction + verification check
  python -m tests.evaluate_samples --live   # full AI + verification benchmark (uses GEMINI_API_KEY)
"""

import argparse
import csv
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv

from src.extract import extract_text, validate_upload
from src.llm import explain_document, get_mime_type
from src.reminder import suggest_deadline
from src.schema import NoticeExplanation
from src.verify import extract_calendar_dates, extract_decimal_amounts, verify_explanation


@dataclass(frozen=True)
class SampleEvaluation:
    """Evaluation outcome for one expected-results row."""

    filename: str
    outcome: str  # "correct", "wrong", or "unclear"
    details: str


def evaluate_prediction(
    filename: str,
    expected_doc_type: str,
    expected_deadline: str,
    expected_amount: str,
    explanation: NoticeExplanation,
    extracted_text: str,
) -> SampleEvaluation:
    """Compare an AI explanation and verification report against expected ground truth."""
    report = verify_explanation(explanation, extracted_text)
    suggestion = suggest_deadline(
        dates=report.dates,
        summary=explanation.summary,
        action_steps=explanation.action_steps,
        extracted_text=extracted_text,
    )

    reasons: list[str] = []
    unclear = False

    if expected_doc_type and expected_doc_type.lower() not in explanation.document_type.lower():
        reasons.append(f"doc_type={explanation.document_type!r} != {expected_doc_type!r}")

    if expected_deadline and expected_deadline.lower() != "not found":
        expected_dates = extract_calendar_dates(expected_deadline)
        actual_dates: set = set()
        if suggestion.suggested_date is not None:
            actual_dates.add(suggestion.suggested_date)
        for item in report.dates:
            actual_dates |= extract_calendar_dates(item.value)

        if not actual_dates:
            unclear = True
            reasons.append("deadline missing")
        elif not (expected_dates & actual_dates):
            reasons.append(f"deadline mismatch (got {sorted(str(d) for d in actual_dates)})")

    if expected_amount and expected_amount.lower() != "not found":
        expected_nums = extract_decimal_amounts(expected_amount)
        actual_nums: set[Decimal] = set()
        for item in report.amounts:
            actual_nums |= extract_decimal_amounts(item.value)

        if not actual_nums:
            unclear = True
            reasons.append("amount missing")
        elif not (expected_nums <= actual_nums):
            reasons.append(f"amount mismatch (got {sorted(str(a) for a in actual_nums)})")

    if not reasons:
        return SampleEvaluation(filename=filename, outcome="correct", details="all expected fields matched")
    if unclear and len(reasons) == 1:
        return SampleEvaluation(filename=filename, outcome="unclear", details="; ".join(reasons))
    return SampleEvaluation(filename=filename, outcome="wrong", details="; ".join(reasons))


def load_expected_rows(csv_path: Path) -> list[dict[str, str]]:
    """Load ground-truth rows from expected_results.csv."""
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def run_benchmark(samples_dir: Path, csv_path: Path, live: bool = False) -> list[SampleEvaluation]:
    """Run extraction (and optional live Gemini AI) across all rows in expected_results.csv."""
    rows = load_expected_rows(csv_path)
    results: list[SampleEvaluation] = []

    for row in rows:
        filename = row["filename"].strip()
        file_path = samples_dir / filename
        if not file_path.exists():
            results.append(SampleEvaluation(filename, "unclear", "sample file missing"))
            continue

        file_bytes = file_path.read_bytes()
        validation = validate_upload(filename, file_bytes)
        if not validation.is_valid or not validation.file_type:
            results.append(SampleEvaluation(filename, "wrong", validation.error_message or "invalid file"))
            continue

        extraction = extract_text(validation.file_type, file_bytes)
        if not live:
            # Offline sanity check: verify expected deadline and amount tokens exist in extracted text
            exp_amt = row.get("expected_amount", "").strip()
            exp_dl = row.get("expected_deadline", "").strip()
            amt_ok = not exp_amt or bool(extract_decimal_amounts(exp_amt) & extract_decimal_amounts(extraction.text))
            dl_ok = not exp_dl or bool(extract_calendar_dates(exp_dl) & extract_calendar_dates(extraction.text))
            if amt_ok and (dl_ok or "15 days" in extraction.text.lower()):
                results.append(SampleEvaluation(filename, "correct", f"offline text extracted ({extraction.method})"))
            else:
                results.append(SampleEvaluation(filename, "unclear", "offline check: verify relative/OCR tokens"))
            continue

        explanation = explain_document(file_bytes=file_bytes, mime_type=get_mime_type(filename), language="English")
        results.append(
            evaluate_prediction(
                filename=filename,
                expected_doc_type=row.get("expected_document_type", "").strip(),
                expected_deadline=row.get("expected_deadline", "").strip(),
                expected_amount=row.get("expected_amount", "").strip(),
                explanation=explanation,
                extracted_text=extraction.text,
            )
        )
    return results


def main(argv: Optional[list[str]] = None) -> int:
    load_dotenv(override=True)
    parser = argparse.ArgumentParser(description="Evaluate NoticeSaathi accuracy on sample notices.")
    parser.add_argument("--live", action="store_true", help="Call live Gemini API using GEMINI_API_KEY.")
    args = parser.parse_args(argv)

    root = Path(__file__).resolve().parent.parent
    results = run_benchmark(root / "samples", root / "samples" / "expected_results.csv", live=args.live)

    counts = {"correct": 0, "wrong": 0, "unclear": 0}
    for res in results:
        counts[res.outcome] += 1
        print(f"[{res.outcome.upper():7s}] {res.filename}: {res.details}")

    print(
        f"\nSummary ({len(results)} notices): "
        f"correct={counts['correct']}, wrong={counts['wrong']}, unclear={counts['unclear']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
