"""Unit tests for Phase 6 error handling and localized messages."""

from types import SimpleNamespace

import pytest

from app import HINDI_LLM_ERRORS, HINDI_VALIDATION_ERRORS, _localized_llm_error, _localized_validation_error
from src.extract import extract_text, validate_upload
from src.llm import AIConfig, LLMError, explain_document


def test_validation_sets_error_codes_and_hindi_translations():
    empty_res = validate_upload("empty.pdf", b"")
    assert empty_res.error_code == "empty_file"
    assert _localized_validation_error(empty_res, "Hindi") == HINDI_VALIDATION_ERRORS["empty_file"]

    bad_ext = validate_upload("doc.docx", b"hello")
    assert bad_ext.error_code == "unsupported_type"
    assert _localized_validation_error(bad_ext, "Hindi") == HINDI_VALIDATION_ERRORS["unsupported_type"]


def test_extract_text_handles_corrupted_bytes_without_crashing():
    img_res = extract_text("image", b"not-an-image")
    assert img_res.text == ""
    assert img_res.warnings

    pdf_res = extract_text("pdf", b"%PDF-broken")
    assert pdf_res.text == ""
    assert pdf_res.warnings


@pytest.mark.parametrize(
    ("exc_text", "expected_code"),
    [
        ("401 UNAUTHENTICATED: Invalid API key", "auth_error"),
        ("429 RESOURCE_EXHAUSTED: Quota exceeded", "rate_limit"),
        ("503 Service Unavailable / deadline_exceeded timeout", "timeout"),
        ("404 NOT_FOUND: This model is no longer available", "model_not_found"),
    ],
)
def test_llm_classifies_api_errors_cleanly(exc_text, expected_code):
    class FailingModels:
        def generate_content(self, **kwargs):
            raise RuntimeError(exc_text)

    fake_client = SimpleNamespace(models=FailingModels())
    with pytest.raises(LLMError) as exc_info:
        explain_document(
            file_bytes=b"img-bytes",
            mime_type="image/png",
            config=AIConfig(api_key="test", model="gemini-3.5-flash-lite"),
            client=fake_client,
        )

    assert exc_info.value.error_code == expected_code
    assert _localized_llm_error(exc_info.value, "Hindi") == HINDI_LLM_ERRORS[expected_code]
