"""Unit tests for Phase 3 Pydantic schema and Gemini AI client."""

import json
from types import SimpleNamespace

from pydantic import ValidationError
import pytest

from src.llm import (
    DEFAULT_GEMINI_MODEL,
    AIConfig,
    LLMError,
    build_system_instruction,
    explain_document,
    get_ai_config,
    get_mime_type,
)
from src.schema import NOT_FOUND, NoticeExplanation, parse_explanation_json


def test_parse_valid_json_explanation():
    payload = {
        "document_type": "GST Notice",
        "summary": "This is a late fee notice for GSTR-3B.",
        "action_steps": ["Check your GST portal.", "Pay the late fee before the due date."],
        "dates": [
            {
                "label": "Due Date",
                "value": "15-01-2027",
                "source_line": "Please pay or reply on or before Due Date: 15-01-2027",
                "is_deadline": True,
            }
        ],
        "amounts": [
            {
                "label": "Total Amount Payable",
                "value": "Rs. 2,450",
                "source_line": "Total Amount Payable: Rs. 2,450",
            }
        ],
    }
    parsed = parse_explanation_json(json.dumps(payload))
    assert parsed.document_type == "GST Notice"
    assert len(parsed.action_steps) == 2
    assert parsed.dates[0].is_deadline is True
    assert parsed.amounts[0].value == "Rs. 2,450"


def test_schema_replaces_blank_or_null_fields_with_not_found():
    payload = {
        "document_type": "   ",
        "summary": None,
        "action_steps": ["  ", "Visit the municipal office."],
        "dates": [{"label": "", "value": None, "source_line": " "}],
        "amounts": [],
    }
    parsed = NoticeExplanation.model_validate(payload)
    assert parsed.document_type == NOT_FOUND
    assert parsed.summary == NOT_FOUND
    assert parsed.action_steps == ["Visit the municipal office."]
    assert parsed.dates[0].label == NOT_FOUND
    assert parsed.dates[0].value == NOT_FOUND
    assert parsed.dates[0].source_line == NOT_FOUND


def test_parse_explanation_strips_markdown_code_fence():
    raw = """```json
    {
      "document_type": "Electricity Bill",
      "summary": "Monthly electricity bill for your shop.",
      "action_steps": [],
      "dates": [],
      "amounts": []
    }
    ```"""
    parsed = parse_explanation_json(raw)
    assert parsed.document_type == "Electricity Bill"


def test_parse_explanation_rejects_invalid_json():
    with pytest.raises(ValidationError):
        parse_explanation_json("{not valid json")


def test_get_ai_config_reads_env_vars(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-123")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-pro")
    cfg = get_ai_config()
    assert cfg.api_key == "test-key-123"
    assert cfg.model == "gemini-2.5-pro"


def test_get_ai_config_uses_default_model_and_rejects_placeholder_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "your_gemini_api_key_here")
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    with pytest.raises(LLMError, match="GEMINI_API_KEY"):
        get_ai_config()

    monkeypatch.setenv("GEMINI_API_KEY", "real-key")
    cfg = get_ai_config()
    assert cfg.model == DEFAULT_GEMINI_MODEL


def test_get_mime_type():
    assert get_mime_type("bill.JPG") == "image/jpeg"
    assert get_mime_type("scan.png") == "image/png"
    assert get_mime_type("notice.pdf") == "application/pdf"
    with pytest.raises(ValueError, match="Unsupported"):
        get_mime_type("doc.txt")


def test_system_instruction_includes_prompt_injection_and_no_guess_rules():
    instruction = build_system_instruction("English")
    assert "DATA" in instruction
    assert "Not found" in instruction
    assert "NEVER guess" in instruction


def test_explain_document_calls_client_and_validates_response():
    captured = {}

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            captured["model"] = model
            captured["contents"] = contents
            captured["config"] = config
            return SimpleNamespace(
                text=json.dumps(
                    {
                        "document_type": "GST Notice",
                        "summary": "Late fee reminder for GSTR-3B.",
                        "action_steps": ["Pay Rs. 2,450 before 15-01-2027."],
                        "dates": [
                            {
                                "label": "Due Date",
                                "value": "15-01-2027",
                                "source_line": "Due Date: 15-01-2027",
                                "is_deadline": True,
                            }
                        ],
                        "amounts": [
                            {
                                "label": "Total Amount Payable",
                                "value": "Rs. 2,450",
                                "source_line": "Total Amount Payable: Rs. 2,450",
                            }
                        ],
                    }
                )
            )

    fake_client = SimpleNamespace(models=FakeModels())
    result = explain_document(
        file_bytes=b"%PDF-sample",
        mime_type="application/pdf",
        language="English",
        config=AIConfig(api_key="test", model="gemini-3.5-flash-lite"),
        client=fake_client,
    )

    assert captured["model"] == "gemini-3.5-flash-lite"
    assert captured["config"].response_mime_type == "application/json"
    assert captured["config"].response_schema is NoticeExplanation
    assert result.document_type == "GST Notice"
    assert result.dates[0].value == "15-01-2027"
    assert result.amounts[0].value == "Rs. 2,450"


def test_explain_document_raises_llm_error_on_bad_json():
    class BadJsonModels:
        def generate_content(self, **kwargs):
            return SimpleNamespace(text="Sorry, I cannot output JSON.")

    fake_client = SimpleNamespace(models=BadJsonModels())
    with pytest.raises(LLMError, match="could not be validated"):
        explain_document(
            file_bytes=b"img-bytes",
            mime_type="image/png",
            config=AIConfig(api_key="test", model="gemini-3.5-flash-lite"),
            client=fake_client,
        )
