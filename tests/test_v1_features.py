"""Tests for sample mode, consent flow, start over, feedback DB, safe logging, and evaluation script."""

import json
import logging
from pathlib import Path
from types import SimpleNamespace

import pytest
from streamlit.testing.v1 import AppTest

from src.llm import AIConfig, LLMError, explain_document
from src.schema import DateEntry, AmountEntry, NoticeExplanation, parse_explanation_json
from src.verify import get_feedback_counts, record_feedback
from tests.evaluate_samples import evaluate_prediction, run_benchmark


def test_schema_supports_unsupported_document_flag():
    raw = json.dumps(
        {
            "is_supported_document": False,
            "document_type": "Unsupported document",
            "summary": "This appears to be a restaurant receipt, not a government notice or electricity bill.",
            "action_steps": [],
            "dates": [],
            "amounts": [],
        }
    )
    parsed = parse_explanation_json(raw)
    assert parsed.is_supported_document is False
    assert parsed.document_type == "Unsupported document"


def test_logging_records_timing_and_error_without_document_text(caplog):
    secret_notice_text = "CONFIDENTIAL_NOTICE_BODY_XYZ_999"

    class FakeModels:
        def generate_content(self, **kwargs):
            return SimpleNamespace(
                text=json.dumps(
                    {
                        "is_supported_document": True,
                        "document_type": "GST Notice",
                        "summary": "Late fee reminder.",
                        "action_steps": ["Pay fee."],
                        "dates": [],
                        "amounts": [],
                    }
                )
            )

    with caplog.at_level(logging.INFO, logger="noticesaathi"):
        explain_document(
            file_bytes=secret_notice_text.encode("utf-8"),
            mime_type="application/pdf",
            language="English",
            config=AIConfig(api_key="test-key", model="gemini-3.5-flash-lite"),
            client=SimpleNamespace(models=FakeModels()),
        )

    assert any("event=explain_success" in rec.message and "duration_ms=" in rec.message for rec in caplog.records)
    assert all(secret_notice_text not in rec.message for rec in caplog.records)

    class FailingModels:
        def generate_content(self, **kwargs):
            raise RuntimeError("429 quota exceeded")

    caplog.clear()
    with caplog.at_level(logging.WARNING, logger="noticesaathi"):
        with pytest.raises(LLMError):
            explain_document(
                file_bytes=secret_notice_text.encode("utf-8"),
                mime_type="application/pdf",
                config=AIConfig(api_key="test-key", model="gemini-3.5-flash-lite"),
                client=SimpleNamespace(models=FailingModels()),
            )
    assert any("event=explain_error" in rec.message and "error_code=rate_limit" in rec.message for rec in caplog.records)
    assert all(secret_notice_text not in rec.message for rec in caplog.records)


def test_feedback_db_stores_only_choice_and_doc_type(tmp_path):
    db_path = tmp_path / "feedback.db"
    assert get_feedback_counts(db_path) == {"correct": 0, "wrong": 0}

    record_feedback("correct", "GST Notice", db_path=db_path)
    record_feedback("correct", "Electricity Bill", db_path=db_path)
    record_feedback("wrong_date", "Shop Licence Letter", db_path=db_path)
    record_feedback("incorrect_summary", "GST Notice", db_path=db_path)
    record_feedback("incorrect_action_steps", "GST Notice", db_path=db_path)
    record_feedback("missing_information", "Electricity Bill", db_path=db_path)
    assert get_feedback_counts(db_path) == {"correct": 2, "wrong": 4}

    with pytest.raises(ValueError, match="Invalid feedback choice"):
        record_feedback("maybe", "GST Notice", db_path=db_path)


def test_evaluate_prediction_and_offline_benchmark():
    exp = NoticeExplanation(
        is_supported_document=True,
        document_type="GST Notice",
        summary="Pay Rs. 2,450 by 15-01-2027.",
        action_steps=["Pay fee."],
        dates=[DateEntry(label="Due Date", value="15-01-2027", source_line="Due Date: 15-01-2027", is_deadline=True)],
        amounts=[AmountEntry(label="Total", value="Rs. 2,450", source_line="Total: Rs. 2,450")],
    )
    ok = evaluate_prediction("sample.pdf", "GST Notice", "15-01-2027", "2450", exp, "Due Date: 15-01-2027\nTotal: Rs. 2,450")
    assert ok.outcome == "correct"

    wrong = evaluate_prediction("sample.pdf", "GST Notice", "20-01-2027", "2450", exp, "Due Date: 15-01-2027\nTotal: Rs. 2,450")
    assert wrong.outcome == "wrong"

    root = Path(__file__).resolve().parent.parent
    offline_results = run_benchmark(root / "samples", root / "samples" / "expected_results.csv", live=False)
    assert len(offline_results) == 3
    assert all(r.outcome == "correct" for r in offline_results)


def test_app_sample_mode_consent_and_start_over():
    app_path = Path(__file__).resolve().parent.parent / "app.py"
    at = AppTest.from_file(app_path, default_timeout=15).run()
    assert not at.exception

    # Click "GST Notice" sample button
    sample_btn = next(b for b in at.button if b.key == "sample_sample_gst_notice.pdf")
    sample_btn.click().run()
    assert not at.exception

    # Explain Notice button starts disabled until consent checkbox is checked
    explain_btn = next(b for b in at.button if b.label == "Explain Notice")
    assert explain_btn.disabled is True

    consent_cb = next(c for c in at.checkbox if c.key == "ai_consent_ok")
    consent_cb.check().run()
    explain_btn = next(b for b in at.button if b.label == "Explain Notice")
    assert explain_btn.disabled is False

    # Start over returns cleanly to landing view
    start_over_btn = next(b for b in at.button if b.key == "btn_start_over")
    start_over_btn.click().run()
    assert not at.exception
    assert any("at the speed of clarity" in md.value for md in at.markdown)
