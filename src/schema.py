"""Pydantic schemas for validating NoticeSaathi AI JSON output."""

import re
from typing import Optional

from pydantic import BaseModel, Field, field_validator

NOT_FOUND = "Not found"


def _normalize_text_or_not_found(value: Optional[str]) -> str:
    """Return stripped text, or 'Not found' if None or blank."""
    if value is None:
        return NOT_FOUND
    cleaned = value.strip()
    return cleaned if cleaned else NOT_FOUND


class DateEntry(BaseModel):
    """A single date extracted from the document along with its verbatim supporting line."""

    label: str = Field(description="What this date represents, e.g. 'Reply Deadline' or 'Due Date'.")
    value: str = Field(description="The date value as shown in the document, or 'Not found'.")
    source_line: str = Field(
        description="Exact verbatim line from the document that contains this date, or 'Not found'."
    )
    is_deadline: bool = Field(
        default=False,
        description="True if the shop owner must pay, reply, or take action by this date.",
    )

    @field_validator("label", "value", "source_line", mode="before")
    @classmethod
    def _clean_fields(cls, value: Optional[str]) -> str:
        return _normalize_text_or_not_found(value)


class AmountEntry(BaseModel):
    """A single monetary amount extracted from the document along with its verbatim supporting line."""

    label: str = Field(description="What this amount represents, e.g. 'Total Amount Payable' or 'Late Fee'.")
    value: str = Field(description="The amount as shown in the document, e.g. 'Rs. 2,450', or 'Not found'.")
    source_line: str = Field(
        description="Exact verbatim line from the document that contains this amount, or 'Not found'."
    )

    @field_validator("label", "value", "source_line", mode="before")
    @classmethod
    def _clean_fields(cls, value: Optional[str]) -> str:
        return _normalize_text_or_not_found(value)


class NoticeExplanation(BaseModel):
    """Structured explanation returned by the AI model and validated by Pydantic."""

    is_supported_document: bool = Field(
        default=True,
        description=(
            "True if this is a GST/tax/government notice, shop/trade licence letter, or electricity/utility bill. "
            "False if it is an unrelated photo, selfie, meme, blank page, or unsupported document."
        ),
    )
    document_type: str = Field(
        description="Document category such as 'GST Notice', 'Shop Licence Letter', 'Electricity Bill', 'Unsupported document', or 'Not found'."
    )
    summary: str = Field(
        description="Short 2-4 sentence plain-language explanation for a small shop owner, or 'Not found'."
    )
    action_steps: list[str] = Field(
        default_factory=list,
        description="Clear, practical steps the shop owner should take next. Empty list if none found.",
    )
    dates: list[DateEntry] = Field(
        default_factory=list,
        description="Important dates found in the document with exact supporting lines.",
    )
    amounts: list[AmountEntry] = Field(
        default_factory=list,
        description="Monetary amounts found in the document with exact supporting lines.",
    )

    @field_validator("document_type", "summary", mode="before")
    @classmethod
    def _clean_core_strings(cls, value: Optional[str]) -> str:
        return _normalize_text_or_not_found(value)

    @field_validator("action_steps", mode="before")
    @classmethod
    def _clean_action_steps(cls, value: Optional[list[str]]) -> list[str]:
        if not value:
            return []
        return [item.strip() for item in value if isinstance(item, str) and item.strip()]


def _strip_json_code_fence(raw_text: str) -> str:
    """Remove optional ```json ... ``` markdown fences if a model wraps its JSON."""
    text = raw_text.strip()
    fenced = re.match(r"^```(?:json)?\s*\n?(.*?)\n?\s*```$", text, flags=re.DOTALL | re.IGNORECASE)
    return fenced.group(1).strip() if fenced else text


def parse_explanation_json(raw_json: str) -> NoticeExplanation:
    """Parse and validate raw JSON string into a NoticeExplanation model."""
    if not raw_json or not raw_json.strip():
        raise ValueError("AI returned an empty response.")
    cleaned = _strip_json_code_fence(raw_json)
    return NoticeExplanation.model_validate_json(cleaned)
