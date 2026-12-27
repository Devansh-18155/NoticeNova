import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalysisPanel } from "@/components/AnalysisPanel";
import { ExportToolbar } from "@/components/ExportToolbar";
import { StatusSummaryBar } from "@/components/StatusSummaryBar";
import { calculateDeadline, formatIsoToIndianDate } from "@/lib/deadline";
import { UI_COPY } from "@/lib/i18n";
import { maskSensitiveData } from "@/lib/masking";
import type { NoticeExplanation } from "@/lib/schema";
import { verifyExplanation } from "@/lib/verify";

describe("Phase 4 Results UI copy, DD/MM/YYYY formatting, and masking", () => {
  it("contains zero technical jargon (ISO, JSON, Phase, चरण) in user-facing copy", () => {
    for (const lang of ["English", "Hindi"] as const) {
      const entries = Object.entries(UI_COPY[lang]);
      for (const [key, value] of entries) {
        expect(value.trim().length, `${lang}.${key} should be non-empty`).toBeGreaterThan(0);
        expect(value, `${lang}.${key} must not expose ISO`).not.toMatch(/\bISO\b/i);
        expect(value, `${lang}.${key} must not expose JSON`).not.toMatch(/\bJSON\b/i);
        expect(value, `${lang}.${key} must not expose Phase`).not.toMatch(/\bPhase\b/i);
        expect(value, `${lang}.${key} must not expose चरण`).not.toContain("चरण");
      }
    }
  });

  it('includes "Verification unavailable" and "Not found" cleanly in English and Hindi copy', () => {
    expect(UI_COPY.English.verificationUnavailableText).toContain("Verification unavailable");
    expect(UI_COPY.Hindi.verificationUnavailableText).toContain("Verification unavailable");
    expect(UI_COPY.English.amountNotFound).toBe("Not found");
    expect(UI_COPY.Hindi.amountNotFound).toContain("Not found");
  });

  it("formats YYYY-MM-DD dates as DD/MM/YYYY without timezone shift", () => {
    expect(formatIsoToIndianDate("2020-08-26")).toBe("26/08/2020");
    expect(formatIsoToIndianDate("2020-09-10")).toBe("10/09/2020");
    expect(formatIsoToIndianDate("2027-01-15")).toBe("15/01/2027");
    expect(formatIsoToIndianDate(null)).toBeNull();
  });

  it("masks GSTIN, PAN, Aadhaar, and account numbers inside source lines and displayed outputs", () => {
    const sourceLine = "GSTIN: 27AABCU9603R1ZM | PAN ABCDE1234F | Date: 26/08/2020";
    const maskedSource = maskSensitiveData(sourceLine).maskedText;
    expect(maskedSource).toContain("27**********1ZM");
    expect(maskedSource).toContain("XXXXXX234F");
    expect(maskedSource).toContain("26/08/2020");
    expect(maskedSource).not.toContain("AABCU9603R");
    expect(maskedSource).not.toContain("ABCDE1234F");

    const summary = "Notice for Account No: 987654321012 and Aadhaar 1234 5678 9012.";
    const maskedSummary = maskSensitiveData(summary).maskedText;
    expect(maskedSummary).not.toContain("987654321012");
    expect(maskedSummary).not.toContain("1234 5678 9012");
    expect(maskedSummary).toContain("XXXX-XXXX-9012");
  });

  it("renders Hindi Results UI, StatusSummaryBar (Confirm deadline), and Print-to-PDF toolbar cleanly", () => {
    const hindiLicence: NoticeExplanation = {
      is_supported_document: true,
      document_type: "दुकान लाइसेंस नवीनीकरण पत्र",
      summary: "वार्षिक लाइसेंस नवीनीकरण शुल्क Rs. 750 जमा करें।",
      action_steps: ["15 दिनों के भीतर शुल्क जमा करें।"],
      notice_date: { iso_date: "2027-01-02", source_line: "Notice Date: 02-01-2027" },
      response_period: { days: 15, source_line: "within 15 days from notice date" },
      explicit_due_date: { iso_date: null, source_line: "Not found" },
      other_dates: [],
      amounts: [
        {
          label: "नवीनीकरण शुल्क",
          numeric_value: 750,
          currency: "INR",
          display_value: "Rs. 750",
          source_line: "Renewal Fee Payable: Rs. 750",
        },
      ],
    };

    const ocr = [
      "Notice Date: 02-01-2027",
      "Renewal Fee Payable: Rs. 750",
      "Please submit renewal application and fee within 15 days from notice date.",
    ].join("\n");

    const report = verifyExplanation(hindiLicence, ocr);
    const deadline = calculateDeadline(hindiLicence, "2026-12-27");
    const copy = UI_COPY.Hindi;

    const statusHtml = renderToStaticMarkup(
      createElement(StatusSummaryBar, {
        explanation: hindiLicence,
        report,
        deadline,
        copy,
      })
    );
    expect(statusHtml).toContain("अंतिम तारीख की पुष्टि करें");
    expect(statusHtml).toContain("दुकान लाइसेंस नवीनीकरण पत्र");

    const panelHtml = renderToStaticMarkup(
      createElement(AnalysisPanel, {
        explanation: hindiLicence,
        hasOtherLanguageExplanation: true,
        report,
        deadline,
        model: "gemini-3.5-flash-lite",
        durationMs: 1200,
        payloadInfo: "1.1 KB भेजा गया",
        isExplaining: false,
        consentAccepted: true,
        errorMessage: null,
        onExplainInCurrentLanguage: () => {},
        copy,
      })
    );
    expect(panelHtml).toContain("02/01/2027");
    expect(panelHtml).toContain("17/01/2027");
    expect(panelHtml).toContain("15 दिन");
    expect(panelHtml).toContain("अनुमानित · पुष्टि आवश्यक");
    expect(panelHtml).toContain("राशि");

    const exportHtml = renderToStaticMarkup(
      createElement(ExportToolbar, {
        explanation: hindiLicence,
        report,
        deadline,
        confirmed: false,
        onConfirmedChange: () => {},
        language: "Hindi",
        copy,
      })
    );
    expect(exportHtml).toContain("PDF प्रिंट / सेव करें");
    expect(exportHtml).toContain("असत्यापित (Unverified)");
    expect(exportHtml).toContain("कैलेंडर रिमाइंडर (.ics) डाउनलोड करें");
    expect(exportHtml.toLowerCase()).not.toContain("whatsapp");
  });
});
