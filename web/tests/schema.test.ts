import { describe, expect, it } from "vitest";
import {
  ExplainRequestSchema,
  NOT_FOUND,
  parseExplanationJson,
} from "@/lib/schema";

describe("NoticeExplanationSchema & parseExplanationJson", () => {
  it("parses fenced JSON with language-independent fields and source lines", () => {
    const raw = [
      "```json",
      JSON.stringify({
        is_supported_document: true,
        document_type: "GST Return Defaulter Notice",
        summary: "GSTR-3B for July 2020 is pending.",
        action_steps: ["File GSTR-3B on the GST portal.", ""],
        notice_date: {
          iso_date: "2020-08-26",
          source_line: "Date: 26/08/2020",
        },
        response_period: {
          days: 15,
          source_line: "furnish the said return within 15 days",
        },
        explicit_due_date: {
          iso_date: null,
          source_line: "",
        },
        other_dates: [],
        amounts: [
          {
            label: "Late Fee",
            numeric_value: 2450,
            currency: "inr",
            display_value: "Rs. 2,450",
            source_line: "Total Amount Payable: Rs. 2,450",
          },
        ],
      }),
      "```",
    ].join("\n");

    const parsed = parseExplanationJson(raw);
    expect(parsed.notice_date.iso_date).toBe("2020-08-26");
    expect(parsed.response_period.days).toBe(15);
    expect(parsed.explicit_due_date.iso_date).toBeNull();
    expect(parsed.explicit_due_date.source_line).toBe(NOT_FOUND);
    expect(parsed.action_steps).toEqual(["File GSTR-3B on the GST portal."]);
    expect(parsed.amounts[0].numeric_value).toBe(2450);
    expect(parsed.amounts[0].currency).toBe("INR");
  });

  it("rejects impossible calendar dates like 2020-02-31", () => {
    expect(() =>
      parseExplanationJson(
        JSON.stringify({
          is_supported_document: true,
          document_type: "Notice",
          summary: "Summary",
          action_steps: [],
          notice_date: { iso_date: "2020-02-31", source_line: "Date: 31/02/2020" },
          response_period: { days: null, source_line: "Not found" },
          explicit_due_date: { iso_date: null, source_line: "Not found" },
          other_dates: [],
          amounts: [],
        })
      )
    ).toThrow();
  });

  it("requires explicit consentAccepted: true in ExplainRequestSchema", () => {
    const res = ExplainRequestSchema.safeParse({
      consentAccepted: false,
      language: "English",
      attachments: [{ mimeType: "application/pdf", dataBase64: "JVBERi0=" }],
    });
    expect(res.success).toBe(false);
  });
});
