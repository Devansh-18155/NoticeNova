import { jsPDF } from "jspdf";
import {
  addCalendarDays,
  formatIsoToIndianDate,
  type DeadlineCalculation,
} from "./deadline";
import type { AppLanguage, UiCopy } from "./i18n";
import { maskSensitiveData } from "./masking";
import { NOT_FOUND, type NoticeExplanation } from "./schema";
import type { VerificationReport } from "./verify";

export interface PdfVerificationBadge {
  verified: boolean;
  label: string;
}

export function maskExportText(text: string | null | undefined): string {
  if (!text) return "";
  return maskSensitiveData(text).maskedText;
}

export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/**
 * Determine whether exported PDF summary should be labelled Verified or Unverified.
 * PDF export itself stays enabled in all cases.
 */
export function getPdfVerificationBadge(
  report: VerificationReport,
  deadline: DeadlineCalculation,
  dateConfirmed: boolean,
  copy: UiCopy
): PdfVerificationBadge {
  const verified =
    report.overallStatus === "verified" &&
    (!deadline.isAssumption || dateConfirmed || deadline.source === "explicit");
  return {
    verified,
    label: verified ? copy.exportVerifiedBadge : copy.exportUnverifiedBadge,
  };
}

/**
 * Calendar (.ics) export is offered ONLY for a future deadline (never passed, never unknown).
 */
export function canOfferIcsReminder(
  deadline: DeadlineCalculation,
  todayIso: string = new Date().toISOString().slice(0, 10)
): boolean {
  if (!deadline.deadlineIso || deadline.isPast) {
    return false;
  }
  return deadline.deadlineIso >= todayIso;
}

export function isValidFutureIcsDate(
  selectedIso: string,
  todayIso: string = new Date().toISOString().slice(0, 10)
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedIso)) return false;
  const [y, m, d] = selectedIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const validCalendar =
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d;
  if (!validCalendar) return false;
  return selectedIso >= todayIso;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/**
 * Build an RFC 5545 all-day .ics calendar reminder with sensitive IDs masked.
 */
export function buildIcsReminder(params: {
  deadlineIso: string;
  title: string;
  description: string;
  nowUtc?: Date;
}): string {
  const { deadlineIso, title, description, nowUtc = new Date() } = params;
  const dtStart = deadlineIso.replace(/-/g, "");
  const dtEnd = addCalendarDays(deadlineIso, 1).replace(/-/g, "");

  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${nowUtc.getUTCFullYear()}${pad(nowUtc.getUTCMonth() + 1)}${pad(
    nowUtc.getUTCDate()
  )}T${pad(nowUtc.getUTCHours())}${pad(nowUtc.getUTCMinutes())}${pad(
    nowUtc.getUTCSeconds()
  )}Z`;

  const safeTitle = maskExportText(title.trim() || "NoticeSaathi Deadline Reminder");
  const safeDescription = maskExportText(description.trim() || "Review notice action steps.");
  const uid = `noticesaathi-${dtStart}-${stamp}@noticesaathi.local`;

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NoticeSaathi//Deadline Reminder//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${escapeIcsText(safeTitle)}`,
    `DESCRIPTION:${escapeIcsText(safeDescription)}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(`Reminder: ${safeTitle}`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export interface SummaryReportInput {
  explanation: NoticeExplanation;
  report: VerificationReport;
  deadline: DeadlineCalculation;
  verificationLabel: string;
  language: AppLanguage;
  copy: UiCopy;
}

/**
 * Plain-text Copy Summary output with DD/MM/YYYY dates and masked IDs (no WhatsApp links).
 */
export function buildPlainSummaryReport({
  explanation,
  deadline,
  verificationLabel,
  copy,
}: SummaryReportInput): string {
  const noticeDateStr = formatIsoToIndianDate(deadline.noticeDateIso) ?? copy.notFoundText;
  const responseStr =
    deadline.daysWindow !== null
      ? copy.daysUnit.replace("{days}", String(deadline.daysWindow))
      : copy.notFoundText;
  const deadlineStr = formatIsoToIndianDate(deadline.deadlineIso) ?? copy.notFoundText;

  const lines: string[] = [
    copy.printReportTitle,
    `${copy.statusExtractionLbl}: ${verificationLabel}`,
    `${copy.statusDocTypeLbl}: ${maskExportText(explanation.document_type)}`,
    "",
    `${copy.summaryTitle}:`,
    maskExportText(explanation.summary),
    "",
    `${copy.actionStepsTitle}:`,
  ];

  if (explanation.action_steps.length > 0) {
    explanation.action_steps.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${maskExportText(step)}`);
    });
  } else {
    lines.push(`- ${copy.notFoundText}`);
  }

  lines.push(
    "",
    `${copy.deadlineBoxTitle}:`,
    `- ${copy.noticeDateLbl}: ${noticeDateStr} (${copy.sourceLineLbl}: ${maskExportText(
      explanation.notice_date.source_line
    )})`,
    `- ${copy.responsePeriodLbl}: ${responseStr}`,
    `- ${
      deadline.source === "explicit"
        ? copy.explicitDueDateLbl
        : copy.calculatedDeadlineLbl
    }: ${deadlineStr}${deadline.isAssumption ? ` [${copy.assumptionBadge}]` : ""}`
  );

  if (deadline.isPast && deadlineStr !== copy.notFoundText) {
    lines.push(
      `- ${copy.passedDeadlineTitle}: ${copy.passedDeadlineBody
        .replace("{date}", deadlineStr)
        .replace("{days}", String(deadline.daysOverdue ?? 0))}`
    );
  }

  lines.push("", `${copy.amountsTitle}:`);
  if (explanation.amounts.length === 0) {
    lines.push(`- ${copy.amountNotFound}`);
  } else {
    for (const amt of explanation.amounts) {
      const amtText =
        amt.display_value && amt.display_value !== NOT_FOUND
          ? maskExportText(amt.display_value)
          : amt.numeric_value !== null
            ? `${amt.currency} ${amt.numeric_value}`
            : copy.amountNotFound;
      lines.push(
        `- ${maskExportText(amt.label)}: ${amtText} (${copy.sourceLineLbl}: ${maskExportText(
          amt.source_line
        )})`
      );
    }
  }

  lines.push("", copy.printDisclaimer);
  return lines.join("\n");
}

function pdfSafeAscii(text: string): string {
  return maskExportText(text)
    .replace(/₹/g, "Rs. ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\n]/g, " ");
}

/**
 * Check whether browser Print-to-PDF should be used (Hindi UI or any Devanagari script,
 * since jsPDF built-in Helvetica breaks Devanagari glyphs and matra shaping).
 */
export function shouldUseBrowserPrintPdf(
  language: AppLanguage,
  explanation: NoticeExplanation
): boolean {
  if (language === "Hindi") return true;
  const combined = [
    explanation.document_type,
    explanation.summary,
    ...explanation.action_steps,
    explanation.notice_date.source_line,
    explanation.response_period.source_line,
    explanation.explicit_due_date.source_line,
    ...explanation.amounts.map((a) => `${a.label} ${a.display_value} ${a.source_line}`),
  ].join(" ");
  return containsDevanagari(combined);
}

/**
 * Generate a masked English PDF summary with jsPDF, clearly labelled Verified or Unverified.
 */
export function buildEnglishPdfBytes(params: {
  explanation: NoticeExplanation;
  deadline: DeadlineCalculation;
  verificationLabel: string;
  selectedDateIso?: string | null;
  reminderTitle?: string;
}): Uint8Array {
  const { explanation, deadline, verificationLabel, selectedDateIso, reminderTitle } = params;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const marginX = 16;
  const maxWidth = 178;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > 278) {
      doc.addPage();
      y = 18;
    }
  };

  const writeWrapped = (text: string, fontSize = 10, bold = false, spacingAfter = 2.5) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(fontSize);
    const wrapped = doc.splitTextToSize(pdfSafeAscii(text), maxWidth) as string[];
    const lineHeight = fontSize * 0.44;
    ensureSpace(wrapped.length * lineHeight + spacingAfter);
    for (const line of wrapped) {
      doc.text(line, marginX, y);
      y += lineHeight;
    }
    y += spacingAfter;
  };

  writeWrapped("NoticeSaathi - Document Summary", 16, true, 1.5);
  writeWrapped(
    `Verification Status: ${verificationLabel}   |   Document Type: ${explanation.document_type}`,
    10,
    true,
    4
  );

  if (reminderTitle) {
    writeWrapped(`Reference Title: ${reminderTitle}`, 10, false, 3);
  }

  writeWrapped("Summary", 12, true, 1.5);
  writeWrapped(explanation.summary, 10, false, 4);

  writeWrapped("Action Checklist", 12, true, 1.5);
  if (explanation.action_steps.length > 0) {
    explanation.action_steps.forEach((step, idx) => {
      writeWrapped(`${idx + 1}. ${step}`, 10, false, 2);
    });
  } else {
    writeWrapped("Not found", 10, false, 2);
  }
  y += 2;

  writeWrapped("Deadline Breakdown", 12, true, 1.5);
  const noticeDateStr = formatIsoToIndianDate(deadline.noticeDateIso) ?? "Not found";
  const periodStr = deadline.daysWindow !== null ? `${deadline.daysWindow} days` : "Not found";
  const finalDateStr =
    formatIsoToIndianDate(selectedDateIso || deadline.deadlineIso) ?? "Not found";

  writeWrapped(
    `Notice Date: ${noticeDateStr} (Original line: ${explanation.notice_date.source_line})`,
    10,
    false,
    1.5
  );
  writeWrapped(`Response Period: ${periodStr}`, 10, false, 1.5);
  writeWrapped(
    `Deadline: ${finalDateStr}${deadline.isAssumption ? " (Calculated assumption - confirm date)" : ""}`,
    10,
    false,
    3
  );

  if (deadline.isPast && finalDateStr !== "Not found") {
    writeWrapped(
      `Warning: Historical deadline (${finalDateStr}) has already passed. Check the relevant portal before taking action.`,
      10,
      true,
      3
    );
  }

  writeWrapped("Amounts", 12, true, 1.5);
  if (explanation.amounts.length === 0) {
    writeWrapped("Not found", 10, false, 3);
  } else {
    for (const amt of explanation.amounts) {
      const displayVal =
        amt.display_value && amt.display_value !== NOT_FOUND
          ? amt.display_value
          : amt.numeric_value !== null
            ? `${amt.currency} ${amt.numeric_value}`
            : "Not found";
      writeWrapped(
        `- ${amt.label}: ${displayVal} (Original line: ${amt.source_line})`,
        10,
        false,
        1.5
      );
    }
  }

  y += 4;
  writeWrapped(
    "Note: Informational summary only. Not legal or tax advice. Sensitive IDs are masked in this report.",
    8.5,
    false,
    0
  );

  return new Uint8Array(doc.output("arraybuffer"));
}
