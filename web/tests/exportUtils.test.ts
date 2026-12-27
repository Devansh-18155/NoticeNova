import { describe, expect, it } from "vitest";
import { describeMismatchedFields } from "@/components/StatusSummaryBar";
import { calculateDeadline } from "@/lib/deadline";
import {
  buildEnglishPdfBytes,
  buildIcsReminder,
  buildPlainSummaryReport,
  canOfferIcsReminder,
  getPdfVerificationBadge,
  isValidFutureIcsDate,
  shouldUseBrowserPrintPdf,
} from "@/lib/exportUtils";
import { UI_COPY } from "@/lib/i18n";
import type { NoticeExplanation } from "@/lib/schema";
import { verifyExplanation } from "@/lib/verify";

const FUTURE_BILL: NoticeExplanation = {
  is_supported_document: true,
  document_type: "Electricity Bill (GSTIN 27AABCU9603R1ZM)",
  summary: "Pay Rs. 3,120 for Account No: 987654321012 before 22/01/2027.",
  action_steps: ["Pay via portal using PAN ABCDE1234F."],
  notice_date: { iso_date: "2027-01-05", source_line: "Bill Date: 05-01-2027" },
  response_period: { days: null, source_line: "Not found" },
  explicit_due_date: { iso_date: "2027-01-22", source_line: "Due Date: 22-01-2027" },
  other_dates: [],
  amounts: [
    {
      label: "Total Amount Payable",
      numeric_value: 3120,
      currency: "INR",
      display_value: "Rs. 3,120",
      source_line: "Total Amount Payable: Rs. 3,120",
    },
  ],
};

const FUTURE_OCR = [
  "Bill Date: 05-01-2027",
  "Due Date: 22-01-2027",
  "Total Amount Payable: Rs. 3,120",
].join("\n");

describe("Phase 5 Exports & Status Clarity", () => {
  it("reports mismatched fields clearly in describeMismatchedFields", () => {
    const report = verifyExplanation(FUTURE_BILL, "Total Amount Payable: Rs. 9,999");
    expect(report.overallStatus).toBe("manual_review");
    expect(describeMismatchedFields(report, UI_COPY.English)).toEqual([
      "Notice date",
      "Due date",
      "Amount",
    ]);
    expect(describeMismatchedFields(report, UI_COPY.Hindi)).toEqual([
      "नोटिस तारीख",
      "अंतिम तारीख",
      "राशि",
    ]);
  });

  it("offers .ics ONLY for confirmed future deadlines, never passed or unknown", () => {
    const futureDeadline = calculateDeadline(FUTURE_BILL, "2026-12-27");
    expect(canOfferIcsReminder(futureDeadline, "2026-12-27")).toBe(true);
    expect(isValidFutureIcsDate("2027-01-22", "2026-12-27")).toBe(true);
    expect(isValidFutureIcsDate("2020-09-10", "2026-12-27")).toBe(false);

    const passedDeadline = calculateDeadline(
      {
        notice_date: { iso_date: "2020-08-26", source_line: "Date: 26/08/2020" },
        response_period: { days: 15, source_line: "within 15 days" },
        explicit_due_date: { iso_date: null, source_line: "Not found" },
      },
      "2026-12-27"
    );
    expect(canOfferIcsReminder(passedDeadline, "2026-12-27")).toBe(false);

    const unknownDeadline = calculateDeadline(
      {
        notice_date: { iso_date: null, source_line: "Not found" },
        response_period: { days: null, source_line: "Not found" },
        explicit_due_date: { iso_date: null, source_line: "Not found" },
      },
      "2026-12-27"
    );
    expect(canOfferIcsReminder(unknownDeadline, "2026-12-27")).toBe(false);
  });

  it("masks GSTIN, PAN, and account numbers inside .ics and Copy Summary, with zero WhatsApp links", () => {
    const report = verifyExplanation(FUTURE_BILL, FUTURE_OCR);
    const deadline = calculateDeadline(FUTURE_BILL, "2026-12-27");
    const badge = getPdfVerificationBadge(report, deadline, true, UI_COPY.English);
    expect(badge.label).toBe("Verified");

    const ics = buildIcsReminder({
      deadlineIso: "2027-01-22",
      title: "Pay Bill GSTIN 27AABCU9603R1ZM",
      description: "Account No: 987654321012 and PAN ABCDE1234F",
    });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270122");
    expect(ics).toContain("DTEND;VALUE=DATE:20270123");
    expect(ics).not.toContain("AABCU9603R");
    expect(ics).not.toContain("987654321012");
    expect(ics).not.toContain("ABCDE1234F");

    const plainEn = buildPlainSummaryReport({
      explanation: FUTURE_BILL,
      report,
      deadline,
      verificationLabel: badge.label,
      language: "English",
      copy: UI_COPY.English,
    });
    expect(plainEn).toContain("22/01/2027");
    expect(plainEn).toContain("Verified");
    expect(plainEn).not.toContain("AABCU9603R");
    expect(plainEn).not.toContain("987654321012");
    expect(plainEn).not.toContain("ABCDE1234F");
    expect(plainEn.toLowerCase()).not.toContain("whatsapp");
    expect(plainEn.toLowerCase()).not.toContain("wa.me");
  });

  it("generates real English PDF bytes labelled Verified/Unverified with masked IDs", () => {
    const deadline = calculateDeadline(FUTURE_BILL, "2026-12-27");
    const bytes = buildEnglishPdfBytes({
      explanation: FUTURE_BILL,
      deadline,
      verificationLabel: "Unverified",
    });
    const textSlice = new TextDecoder("latin1").decode(bytes);
    expect(textSlice.startsWith("%PDF-")).toBe(true);
    expect(textSlice).toContain("Unverified");
    expect(textSlice).not.toContain("AABCU9603R");
    expect(textSlice).not.toContain("987654321012");
  });

  it("routes Hindi/Devanagari summaries to browser Print-to-PDF and keeps English on jsPDF", () => {
    expect(shouldUseBrowserPrintPdf("English", FUTURE_BILL)).toBe(false);
    expect(shouldUseBrowserPrintPdf("Hindi", FUTURE_BILL)).toBe(true);
    expect(
      shouldUseBrowserPrintPdf("English", {
        ...FUTURE_BILL,
        summary: "दुकान लाइसेंस शुल्क जमा करें।",
      })
    ).toBe(true);
  });
});
