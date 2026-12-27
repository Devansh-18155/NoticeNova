"""Unit tests for Phase 4 date and amount verification in src/verify.py."""

from src.schema import NOT_FOUND, AmountEntry, DateEntry, NoticeExplanation
from src.verify import (
    PLEASE_CHECK_ORIGINAL,
    build_field_status_summary,
    get_overall_verification_status,
    verify_amount_entry,
    verify_date_entry,
    verify_explanation,
)


def test_date_matches_exact_text():
    entry = DateEntry(
        label="Due Date",
        value="15-01-2027",
        source_line="Due Date: 15-01-2027",
        is_deadline=True,
    )
    res = verify_date_entry(entry, "Please pay on or before Due Date: 15-01-2027.")
    assert res.status == "verified"
    assert res.is_verified is True
    assert res.display_badge is None


def test_date_matches_across_formats():
    entry = DateEntry(
        label="Due Date",
        value="15 Jan 2027",
        source_line="Due Date: 15 Jan 2027",
        is_deadline=True,
    )
    # Extracted text uses slash DD/MM/YYYY format
    res = verify_date_entry(entry, "Last date for reply: 15/01/2027")
    assert res.status == "verified"
    assert res.is_verified is True

    iso_entry = DateEntry(label="Bill Date", value="2027-01-15", source_line="Bill Date: 2027-01-15")
    res_iso = verify_date_entry(iso_entry, "Bill Date: 15.01.27")
    assert res_iso.status == "verified"


def test_date_mismatch_flags_please_check_original():
    entry = DateEntry(
        label="Due Date",
        value="20-01-2027",
        source_line="Due Date: 20-01-2027",
        is_deadline=True,
    )
    res = verify_date_entry(entry, "Please pay on or before Due Date: 15-01-2027.")
    assert res.status == "mismatch"
    assert res.is_verified is False
    assert res.display_badge == PLEASE_CHECK_ORIGINAL


def test_amount_matches_indian_commas_and_currency_variants():
    entry1 = AmountEntry(
        label="Total Amount",
        value="Rs. 2,450",
        source_line="Total Amount Payable: Rs. 2,450",
    )
    res1 = verify_amount_entry(entry1, "Total Amount Payable: ₹ 2450.00/-")
    assert res1.status == "verified"

    entry2 = AmountEntry(
        label="Tax Demand",
        value="INR 1,25,000",
        source_line="Tax Demand: INR 1,25,000",
    )
    res2 = verify_amount_entry(entry2, "Tax Demand: Rs.125000")
    assert res2.status == "verified"


def test_amount_mismatch_does_not_match_substring_or_date_digits():
    # Rs. 50 must NOT falsely match Rs. 500 or 15 in 15-01-2027
    entry_small = AmountEntry(label="Fee", value="Rs. 50", source_line="Fee: Rs. 50")
    res_small = verify_amount_entry(entry_small, "Date: 15-01-2027\nTotal Fee: Rs. 500")
    assert res_small.status == "mismatch"
    assert res_small.display_badge == PLEASE_CHECK_ORIGINAL

    entry_wrong = AmountEntry(label="Total", value="Rs. 4,250", source_line="Total: Rs. 4,250")
    res_wrong = verify_amount_entry(entry_wrong, "Total Amount Payable: Rs. 2,450")
    assert res_wrong.status == "mismatch"
    assert res_wrong.display_badge == PLEASE_CHECK_ORIGINAL


def test_empty_extracted_text_flags_please_check_original():
    entry = DateEntry(label="Due Date", value="15-01-2027", source_line="Due Date: 15-01-2027")
    res = verify_date_entry(entry, "")
    assert res.status == "mismatch"
    assert res.display_badge == PLEASE_CHECK_ORIGINAL

    amt = AmountEntry(label="Amount", value="Rs. 2,450", source_line="Amount: Rs. 2,450")
    res_amt = verify_amount_entry(amt, "   ")
    assert res_amt.status == "mismatch"
    assert res_amt.display_badge == PLEASE_CHECK_ORIGINAL


def test_not_found_entries_are_not_flagged_as_mismatches():
    explanation = NoticeExplanation(
        document_type="Shop Licence Letter",
        summary="Licence renewal acknowledgement.",
        action_steps=[],
        dates=[DateEntry(label="Due Date", value=NOT_FOUND, source_line=NOT_FOUND)],
        amounts=[AmountEntry(label="Fee", value=NOT_FOUND, source_line=NOT_FOUND)],
    )
    report = verify_explanation(explanation, "Shop Licence Renewal Approved.")
    assert report.has_mismatches is False
    assert report.dates[0].status == "not_found"
    assert report.amounts[0].status == "not_found"


def test_verify_explanation_report_counts():
    explanation = NoticeExplanation(
        document_type="GST Notice",
        summary="Late fee notice.",
        action_steps=["Pay fee before deadline."],
        dates=[
            DateEntry(
                label="Due Date",
                value="15-01-2027",
                source_line="Due Date: 15-01-2027",
                is_deadline=True,
            )
        ],
        amounts=[
            AmountEntry(
                label="Total Amount Payable",
                value="Rs. 2,450",
                source_line="Total Amount Payable: Rs. 2,450",
            ),
            AmountEntry(
                label="Penalty",
                value="Rs. 999",
                source_line="Penalty: Rs. 999",
            ),
        ],
    )
    extracted = "Total Amount Payable: Rs. 2,450\nDue Date: 15-01-2027"
    report = verify_explanation(explanation, extracted)
    assert report.has_mismatches is True
    assert report.verified_count == 2
    assert report.mismatch_count == 1


def test_verify_explanation_deduplicates_repeated_notice_dates():
    explanation = NoticeExplanation(
        document_type="GST Notice",
        summary="Act within 15 days.",
        action_steps=["Reply within 15 days."],
        dates=[
            DateEntry(
                label="Notice Date",
                value="26/08/2020",
                source_line="Dated: 26/08/2020",
                is_deadline=False,
            ),
            DateEntry(
                label="Letter Date",
                value="26-08-2020",
                source_line="Dated: 26/08/2020",
                is_deadline=False,
            ),
        ],
        amounts=[],
    )
    report = verify_explanation(explanation, "Dated: 26/08/2020")
    assert len(report.dates) == 1
    assert report.dates[0].value == "26/08/2020"


def test_get_overall_verification_status():
    explanation = NoticeExplanation(
        document_type="GST Notice",
        summary="Late fee notice.",
        action_steps=["Pay fee."],
        dates=[DateEntry(label="Due Date", value="15-01-2027", source_line="Due Date: 15-01-2027", is_deadline=True)],
        amounts=[],
    )
    assert get_overall_verification_status(None, "") == "extraction_issue"
    assert get_overall_verification_status(None, "Due Date: 15-01-2027") == "ready"

    verified_report = verify_explanation(explanation, "Due Date: 15-01-2027")
    assert get_overall_verification_status(verified_report, "Due Date: 15-01-2027") == "verified"

    mismatch_report = verify_explanation(explanation, "Due Date: 20-01-2027")
    assert get_overall_verification_status(mismatch_report, "Due Date: 20-01-2027") == "manual_review"
    assert get_overall_verification_status(mismatch_report, "") == "extraction_issue"


def test_refine_source_line_isolates_date_from_reference_row():
    entry = DateEntry(
        label="Notice Date",
        value="26/08/2020",
        source_line="Reference No: ZA070820000129Z Date: 26/08/2020",
        is_deadline=False,
    )
    res = verify_date_entry(entry, "Reference No: ZA070820000129Z Date: 26/08/2020")
    assert res.source_line == "Date: 26/08/2020"
    assert res.status == "verified"


def test_build_field_status_summary_reports_partial_and_full_verification():
    explanation = NoticeExplanation(
        document_type="GST Notice",
        summary="Act within 15 days.",
        action_steps=["File return."],
        dates=[DateEntry(label="Notice Date", value="26/08/2020", source_line="Date: 26/08/2020", is_deadline=False)],
        amounts=[],
    )
    report = verify_explanation(explanation, "Date: 26/08/2020")
    partial = build_field_status_summary(
        explanation=explanation,
        report=report,
        extracted_text="Date: 26/08/2020",
        notice_date_item=report.dates[0],
        deadline_source="calculated_from_notice_date",
    )
    assert partial.extraction_status == "partial_verification"
    assert partial.document_classification == "extracted"
    assert partial.notice_date == "matched"
    assert partial.response_deadline == "needs_confirmation"
    assert partial.amount == "not_found"

    full_exp = NoticeExplanation(
        document_type="GST Notice",
        summary="Pay Rs. 2,450 by 15-01-2027.",
        action_steps=["Pay fee."],
        dates=[DateEntry(label="Due Date", value="15-01-2027", source_line="Due Date: 15-01-2027", is_deadline=True)],
        amounts=[AmountEntry(label="Total", value="Rs. 2,450", source_line="Total: Rs. 2,450")],
    )
    full_rep = verify_explanation(full_exp, "Due Date: 15-01-2027\nTotal: Rs. 2,450")
    verified = build_field_status_summary(
        explanation=full_exp,
        report=full_rep,
        extracted_text="Due Date: 15-01-2027\nTotal: Rs. 2,450",
        notice_date_item=None,
        deadline_source="explicit",
    )
    assert verified.extraction_status == "verified"
    assert verified.response_deadline == "matched"
    assert verified.amount == "matched"


def test_date_matches_when_ocr_adds_spaces_around_slashes():
    entry = DateEntry(label="Notice Date", value="26/08/2020", source_line="Date: 26/08/2020")
    res = verify_date_entry(entry, "Date: 26 / 08 / 2020")
    assert res.status == "verified"
    assert res.is_verified is True
