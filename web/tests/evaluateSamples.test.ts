import { describe, expect, it } from "vitest";
import {
  evaluatePrediction,
  parseExpectedResultsCsv,
} from "@/lib/evaluateSamples";
import type { NoticeExplanation } from "@/lib/schema";

describe("evaluateSamples", () => {
  it("parses expected_results.csv rows cleanly", () => {
    const csv = [
      "filename,expected_document_type,expected_deadline,expected_amount,notes",
      "sample_gst_notice.pdf,GST Notice,15-01-2027,2450,Explicit due date",
    ].join("\n");
    const rows = parseExpectedResultsCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0].filename).toBe("sample_gst_notice.pdf");
    expect(rows[0].expected_amount).toBe("2450");
  });

  it("scores correct, wrong, and unclear predictions accurately", () => {
    const licenceExp: NoticeExplanation = {
      is_supported_document: true,
      document_type: "Shop Licence Notice",
      summary: "Renew within 15 days.",
      action_steps: ["Pay Rs. 750."],
      notice_date: { iso_date: "2027-01-02", source_line: "Notice Date: 02-01-2027" },
      response_period: { days: 15, source_line: "within 15 days from notice date" },
      explicit_due_date: { iso_date: null, source_line: "Not found" },
      other_dates: [],
      amounts: [
        {
          label: "Renewal Fee Payable",
          numeric_value: 750,
          currency: "INR",
          display_value: "Rs. 750",
          source_line: "Renewal Fee Payable: Rs. 750",
        },
      ],
    };

    const ok = evaluatePrediction({
      filename: "sample_shop_licence.pdf",
      expectedDocType: "Shop Licence Letter",
      expectedDeadline: "17-01-2027",
      expectedAmount: "750",
      explanation: licenceExp,
      extractedText:
        "Notice Date: 02-01-2027\nRenewal Fee Payable: Rs. 750\nPlease submit within 15 days from notice date.",
    });
    expect(ok.outcome).toBe("correct");

    const gstFullPhrase = evaluatePrediction({
      filename: "sample_gst_notice.pdf",
      expectedDocType: "GST Notice",
      expectedDeadline: "15-01-2027",
      expectedAmount: "2450",
      explanation: {
        ...licenceExp,
        document_type: "Goods and Services Tax Notice",
        notice_date: { iso_date: null, source_line: "Not found" },
        response_period: { days: null, source_line: "Not found" },
        explicit_due_date: { iso_date: "2027-01-15", source_line: "Due Date: 15-01-2027" },
        amounts: [
          {
            label: "Late Fee",
            numeric_value: 2450,
            currency: "INR",
            display_value: "Rs. 2,450",
            source_line: "Total Amount Payable: Rs. 2,450",
          },
        ],
      },
      extractedText: "Due Date: 15-01-2027\nTotal Amount Payable: Rs. 2,450",
    });
    expect(gstFullPhrase.outcome).toBe("correct");

    const missingDeadline = evaluatePrediction({
      filename: "sample_shop_licence.pdf",
      expectedDocType: "Shop Licence Letter",
      expectedDeadline: "17-01-2027",
      expectedAmount: "750",
      explanation: {
        ...licenceExp,
        notice_date: { iso_date: null, source_line: "Not found" },
      },
      extractedText: "Renewal Fee Payable: Rs. 750",
    });
    expect(missingDeadline.outcome).toBe("unclear");

    const wrongAmount = evaluatePrediction({
      filename: "sample_shop_licence.pdf",
      expectedDocType: "Shop Licence Letter",
      expectedDeadline: "17-01-2027",
      expectedAmount: "750",
      explanation: {
        ...licenceExp,
        amounts: [
          {
            label: "Fee",
            numeric_value: 500,
            currency: "INR",
            display_value: "Rs. 500",
            source_line: "Renewal Fee Payable: Rs. 500",
          },
        ],
      },
      extractedText: "Notice Date: 02-01-2027\nRenewal Fee Payable: Rs. 750",
    });
    expect(wrongAmount.outcome).toBe("wrong");
  });
});
