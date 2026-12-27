import type { NoticeExplanation } from "./schema";

export type DeadlineSource =
  | "explicit"
  | "calculated_from_notice_date"
  | "relative_no_start_date"
  | "none";

export interface DeadlineCalculation {
  deadlineIso: string | null; // YYYY-MM-DD or null (never defaulted to today)
  noticeDateIso: string | null;
  daysWindow: number | null;
  source: DeadlineSource;
  isAssumption: boolean;
  isPast: boolean;
  daysOverdue: number | null;
  assumptionKey: "calculated_from_notice" | "relative_missing_start" | null;
}

/**
 * Add signed calendar days to a YYYY-MM-DD date string using UTC calendar math
 * so local timezones never shift the day.
 */
export function addCalendarDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Exact difference in days (laterIso - earlierIso).
 */
export function diffCalendarDays(earlierIso: string, laterIso: string): number {
  const [y1, m1, d1] = earlierIso.split("-").map(Number);
  const [y2, m2, d2] = laterIso.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

/**
 * Format YYYY-MM-DD to DD/MM/YYYY for Indian notices without timezone shifting.
 */
export function formatIsoToIndianDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Compute deadline strictly from language-independent structured fields
 * (`explicit_due_date.iso_date`, `notice_date.iso_date`, `response_period.days`).
 * Never inspects translated summary/action text and never defaults unknown deadlines to today.
 */
export function calculateDeadline(
  explanation: Pick<
    NoticeExplanation,
    "notice_date" | "response_period" | "explicit_due_date"
  >,
  todayIso: string = new Date().toISOString().slice(0, 10)
): DeadlineCalculation {
  const noticeDateIso = explanation.notice_date.iso_date;
  const daysWindow = explanation.response_period.days;
  const explicitDueIso = explanation.explicit_due_date.iso_date;

  // 1. Explicit calendar due date (avoid mistaking notice issue date for explicit due date)
  if (explicitDueIso && explicitDueIso !== noticeDateIso) {
    const overdue = diffCalendarDays(explicitDueIso, todayIso);
    const isPast = overdue > 0;
    return {
      deadlineIso: explicitDueIso,
      noticeDateIso,
      daysWindow,
      source: "explicit",
      isAssumption: false,
      isPast,
      daysOverdue: isPast ? overdue : null,
      assumptionKey: null,
    };
  }

  // 2. Calculated from notice_date + response_period.days (explicitly labeled as assumption)
  if (noticeDateIso && daysWindow !== null) {
    const calculatedIso = addCalendarDays(noticeDateIso, daysWindow);
    const overdue = diffCalendarDays(calculatedIso, todayIso);
    const isPast = overdue > 0;
    return {
      deadlineIso: calculatedIso,
      noticeDateIso,
      daysWindow,
      source: "calculated_from_notice_date",
      isAssumption: true,
      isPast,
      daysOverdue: isPast ? overdue : null,
      assumptionKey: "calculated_from_notice",
    };
  }

  // 3. Relative days stated without a start date -> leave deadline empty
  if (daysWindow !== null && !noticeDateIso) {
    return {
      deadlineIso: null,
      noticeDateIso: null,
      daysWindow,
      source: "relative_no_start_date",
      isAssumption: true,
      isPast: false,
      daysOverdue: null,
      assumptionKey: "relative_missing_start",
    };
  }

  // 4. Unknown deadline -> leave empty (never default to today)
  return {
    deadlineIso: null,
    noticeDateIso,
    daysWindow: null,
    source: "none",
    isAssumption: false,
    isPast: false,
    daysOverdue: null,
    assumptionKey: null,
  };
}

/**
 * Lock language-independent facts (ISO dates, response days, amounts, source lines)
 * to the first explanation generated for the current file so switching between
 * English and Hindi never alters dates, amounts, or deadlines.
 */
export function lockLanguageIndependentFacts(
  baseline: NoticeExplanation | null,
  incoming: NoticeExplanation
): NoticeExplanation {
  if (!baseline || !baseline.is_supported_document || !incoming.is_supported_document) {
    return incoming;
  }

  return {
    ...incoming,
    notice_date: baseline.notice_date,
    response_period: baseline.response_period,
    explicit_due_date: baseline.explicit_due_date,
    other_dates: baseline.other_dates.map((baseDate, idx) => ({
      ...baseDate,
      label: incoming.other_dates[idx]?.label ?? baseDate.label,
    })),
    amounts: baseline.amounts.map((baseAmt, idx) => ({
      ...baseAmt,
      label: incoming.amounts[idx]?.label ?? baseAmt.label,
    })),
  };
}
