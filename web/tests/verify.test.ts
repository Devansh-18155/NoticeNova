import { describe, expect, it } from "vitest";
import { UI_COPY } from "@/lib/i18n";
import type { NoticeExplanation } from "@/lib/schema";
import {
  extractCalendarDates,
  extractDecimalAmounts,
  verifyExplanation,
} from "@/lib/verify";

const BASE_EXPLANATION: NoticeExplanation = {
  is_supported_document: true,
  document_type: "GST Return Defaulter Notice",
  summary: "Return GSTR-3B for July 2020 is pending.",
  action_steps: ["Check the GST portal first."],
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
    source_line: "Not found",
  },
  other_dates: [],
  amounts: [
    {
      label: "Penalty Amount",
      numeric_value: 2450,
      currency: "INR",
      display_value: "Rs. 2,450",
      source_line: "Total Amount Payable: Rs. 2,450",
    },
  ],
};

describe("verifyExplanation (source-line verification & OCR fallback)", () => {
  it("verifies normalized dates, response period, and amounts against matching OCR source lines", () => {
    const ocrText = [
      "Reference No: ZA070820000129Z",
      "Date: 26 / 08 / 2020",
      "You are requested to furnish the said return within 15 days failing which tax liability u/s 62 applies.",
      "Total Amount Payable: Rs. 2,450.00",
    ].join("\n");

    const report = verifyExplanation(BASE_EXPLANATION, ocrText);
    expect(report.hasOcrText).toBe(true);
    expect(report.noticeDate.status).toBe("verified");
    expect(report.responsePeriod.status).toBe("verified");
    expect(report.explicitDueDate.status).toBe("not_found");
    expect(report.amounts[0].status).toBe("verified");
    expect(report.overallStatus).toBe("verified");
    expect(report.hasMismatches).toBe(false);
  });

  it("flags mismatch when a value exists elsewhere in OCR text but NOT on its cited source line", () => {
    const ocrText = [
      "Previous Return Filed Date: 26/08/2020",
      "You are requested to furnish the said return within 30 days.",
      "Total Amount Payable: Rs. 5,000",
    ].join("\n");

    const report = verifyExplanation(BASE_EXPLANATION, ocrText);
    // Notice date AI cited "Date: 26/08/2020", which doesn't match "Previous Return Filed Date: ..." or missing values
    expect(report.responsePeriod.status).toBe("mismatch");
    expect(report.amounts[0].status).toBe("mismatch");
    expect(report.hasMismatches).toBe(true);
    expect(report.overallStatus).toBe("manual_review");

    // Verify mismatch specifically fails when cited line doesn't match OCR line even if date exists elsewhere
    const wrongLineExplanation: NoticeExplanation = {
      ...BASE_EXPLANATION,
      notice_date: {
        iso_date: "2020-08-26",
        source_line: "Hearing Scheduled Date: 26/08/2020",
      },
      response_period: { days: null, source_line: "Not found" },
      amounts: [],
    };
    const dateLineReport = verifyExplanation(
      wrongLineExplanation,
      "Unrelated line: 26/08/2020\nTax Period: July 2020"
    );
    expect(dateLineReport.noticeDate.status).toBe("mismatch");
  });

  it('shows "Verification unavailable" in both English and Hindi when OCR fails/is empty', () => {
    const report = verifyExplanation(BASE_EXPLANATION, "   ");
    expect(report.hasOcrText).toBe(false);
    expect(report.overallStatus).toBe("verification_unavailable");
    expect(report.noticeDate.status).toBe("verification_unavailable");
    expect(report.responsePeriod.status).toBe("verification_unavailable");
    expect(report.amounts[0].status).toBe("verification_unavailable");

    expect(UI_COPY.English.verificationUnavailableText).toContain("Verification unavailable");
    expect(UI_COPY.Hindi.verificationUnavailableText).toContain("Verification unavailable");
    expect(UI_COPY.English.verificationUnavailableBanner).toContain("Verification unavailable");
    expect(UI_COPY.Hindi.verificationUnavailableBanner).toContain("Verification unavailable");
  });

  it("strips u/s section numbers and dates before checking monetary amounts", () => {
    const nums = extractDecimalAmounts(
      "Notice u/s 46 dated 26/08/2020: Penalty Rs. 2,450"
    );
    expect(nums).toContain(2450);
    expect(nums).not.toContain(46);
    expect(nums).not.toContain(2020);
  });

  it("parses text month names as YYYY-MM-DD", () => {
    expect(extractCalendarDates("Issued on 26 Aug, 2020")).toEqual(["2020-08-26"]);
    expect(extractCalendarDates("Due Date: 15-01-2027")).toEqual(["2027-01-15"]);
  });
});
