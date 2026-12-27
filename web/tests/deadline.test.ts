import { describe, expect, it } from "vitest";
import {
  calculateDeadline,
  formatIsoToIndianDate,
  lockLanguageIndependentFacts,
} from "@/lib/deadline";
import type { NoticeExplanation } from "@/lib/schema";
import { verifyExplanation } from "@/lib/verify";

const SAMPLE_OCR_TEXT = [
  "Notice to return defaulter u/s 46 for not filing return",
  "Date: 26/08/2020",
  "You are, therefore, requested to furnish the said return within 15 days.",
  "Penalty Payable: Rs. 5,000",
].join("\n");

const ENGLISH_NOTICE: NoticeExplanation = {
  is_supported_document: true,
  document_type: "GST Notice",
  summary:
    "GSTR-3B return for July 2020 is not filed. The notice is treated as withdrawn if you file before an assessment order is issued.",
  action_steps: [
    "Check on the GST portal first whether July 2020 GSTR-3B is already filed.",
  ],
  notice_date: {
    iso_date: "2020-08-26",
    source_line: "Date: 26/08/2020",
  },
  response_period: {
    days: 15,
    source_line: "You are, therefore, requested to furnish the said return within 15 days.",
  },
  explicit_due_date: {
    iso_date: null,
    source_line: "Not found",
  },
  other_dates: [],
  amounts: [
    {
      label: "Penalty Payable",
      numeric_value: 5000,
      currency: "INR",
      display_value: "Rs. 5,000",
      source_line: "Penalty Payable: Rs. 5,000",
    },
  ],
};

const HINDI_NOTICE: NoticeExplanation = {
  is_supported_document: true,
  document_type: "जीएसटी नोटिस",
  summary:
    "जुलाई 2020 का GSTR-3B रिटर्न दाखिल नहीं हुआ है। मूल्यांकन आदेश जारी होने से पहले रिटर्न दाखिल करने पर नोटिस वापस माना जाएगा।",
  action_steps: [
    "पहले GST पोर्टल पर जांचें कि जुलाई 2020 का रिटर्न पहले ही दाखिल हो चुका है या नहीं।",
  ],
  notice_date: {
    iso_date: "2020-08-26",
    source_line: "Date: 26/08/2020",
  },
  response_period: {
    days: 15,
    source_line: "You are, therefore, requested to furnish the said return within 15 days.",
  },
  explicit_due_date: {
    iso_date: null,
    source_line: "Not found",
  },
  other_dates: [],
  amounts: [
    {
      label: "देय जुर्माना",
      numeric_value: 5000,
      currency: "INR",
      display_value: "Rs. 5,000",
      source_line: "Penalty Payable: Rs. 5,000",
    },
  ],
};

describe("calculateDeadline", () => {
  it("calculates notice_date + response_period.days as an assumption and detects passed deadlines", () => {
    const res = calculateDeadline(ENGLISH_NOTICE, "2026-12-27");
    expect(res.deadlineIso).toBe("2020-09-10");
    expect(formatIsoToIndianDate(res.deadlineIso)).toBe("10/09/2020");
    expect(res.source).toBe("calculated_from_notice_date");
    expect(res.isAssumption).toBe(true);
    expect(res.isPast).toBe(true);
    expect(res.daysOverdue).toBeGreaterThan(2000);
  });

  it("handles future explicit due dates without marking as assumption or past", () => {
    const futureRes = calculateDeadline(
      {
        notice_date: { iso_date: "2026-12-20", source_line: "Date: 20/12/2026" },
        response_period: { days: null, source_line: "Not found" },
        explicit_due_date: { iso_date: "2027-01-15", source_line: "Due Date: 15-01-2027" },
      },
      "2026-12-27"
    );
    expect(futureRes.deadlineIso).toBe("2027-01-15");
    expect(futureRes.source).toBe("explicit");
    expect(futureRes.isAssumption).toBe(false);
    expect(futureRes.isPast).toBe(false);
    expect(futureRes.daysOverdue).toBeNull();
  });

  it("never defaults missing deadlines to today (leaves deadlineIso null)", () => {
    const missingStart = calculateDeadline(
      {
        notice_date: { iso_date: null, source_line: "Not found" },
        response_period: { days: 15, source_line: "within 15 days" },
        explicit_due_date: { iso_date: null, source_line: "Not found" },
      },
      "2026-12-27"
    );
    expect(missingStart.deadlineIso).toBeNull();
    expect(missingStart.source).toBe("relative_no_start_date");
    expect(missingStart.isPast).toBe(false);

    const completelyEmpty = calculateDeadline(
      {
        notice_date: { iso_date: null, source_line: "Not found" },
        response_period: { days: null, source_line: "Not found" },
        explicit_due_date: { iso_date: null, source_line: "Not found" },
      },
      "2026-12-27"
    );
    expect(completelyEmpty.deadlineIso).toBeNull();
    expect(completelyEmpty.source).toBe("none");
  });

  it("gives identical dates, amounts, verification statuses, and deadlines in English and Hindi", () => {
    const enReport = verifyExplanation(ENGLISH_NOTICE, SAMPLE_OCR_TEXT);
    const hiCanonical = lockLanguageIndependentFacts(ENGLISH_NOTICE, HINDI_NOTICE);
    const hiReport = verifyExplanation(hiCanonical, SAMPLE_OCR_TEXT);

    const enDeadline = calculateDeadline(ENGLISH_NOTICE, "2026-12-27");
    const hiDeadline = calculateDeadline(hiCanonical, "2026-12-27");

    expect(hiDeadline).toEqual(enDeadline);
    expect(hiReport.noticeDate.isoDate).toBe(enReport.noticeDate.isoDate);
    expect(hiReport.noticeDate.status).toBe(enReport.noticeDate.status);
    expect(hiReport.responsePeriod.days).toBe(enReport.responsePeriod.days);
    expect(hiReport.responsePeriod.status).toBe(enReport.responsePeriod.status);
    expect(hiReport.explicitDueDate.isoDate).toBe(enReport.explicitDueDate.isoDate);
    expect(hiReport.amounts[0].numericValue).toBe(enReport.amounts[0].numericValue);
    expect(hiReport.amounts[0].status).toBe(enReport.amounts[0].status);
  });
});
