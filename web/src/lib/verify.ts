import {
  NOT_FOUND,
  type AdditionalDateEntry,
  type AmountEntry,
  type LanguageIndependentDate,
  type NoticeExplanation,
  type ResponsePeriod,
} from "./schema";

export const PLEASE_CHECK_ORIGINAL = "Please check the original";
export const VERIFICATION_UNAVAILABLE = "Verification unavailable";

export type FieldVerificationStatus =
  | "verified"
  | "mismatch"
  | "not_found"
  | "verification_unavailable";

export interface VerifiedDateField {
  label: string;
  isoDate: string | null;
  displayValue: string;
  sourceLine: string;
  matchedOcrLine: string | null;
  status: FieldVerificationStatus;
}

export interface VerifiedResponsePeriodField {
  days: number | null;
  sourceLine: string;
  matchedOcrLine: string | null;
  status: FieldVerificationStatus;
}

export interface VerifiedAmountField {
  label: string;
  numericValue: number | null;
  currency: string;
  displayValue: string;
  sourceLine: string;
  matchedOcrLine: string | null;
  status: FieldVerificationStatus;
}

export interface VerificationReport {
  hasOcrText: boolean;
  noticeDate: VerifiedDateField;
  responsePeriod: VerifiedResponsePeriodField;
  explicitDueDate: VerifiedDateField;
  otherDates: VerifiedDateField[];
  amounts: VerifiedAmountField[];
  hasMismatches: boolean;
  overallStatus: "verified" | "manual_review" | "verification_unavailable";
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function makeIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

/**
 * Normalize minor OCR punctuation/whitespace glitches and extract all calendar dates as YYYY-MM-DD.
 */
export function extractCalendarDates(text: string): string[] {
  if (!text) return [];
  const normalized = text
    .replace(/\s*([/.-])\s*/g, "$1")
    .replace(/\s+/g, " ");

  const found = new Set<string>();

  // YYYY-MM-DD or YYYY/MM/DD
  for (const m of normalized.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    const iso = makeIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
    if (iso) found.add(iso);
  }

  // DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
  for (const m of normalized.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g)) {
    const iso = makeIsoDate(Number(m[3]), Number(m[2]), Number(m[1]));
    if (iso) found.add(iso);
  }

  // DD Month YYYY (e.g. "26 August 2020" or "26 Aug, 2020")
  for (const m of normalized.matchAll(
    /\b(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})\b/g
  )) {
    const month = MONTH_MAP[m[2].toLowerCase()];
    if (month) {
      const iso = makeIsoDate(Number(m[3]), month, Number(m[1]));
      if (iso) found.add(iso);
    }
  }

  // Month DD, YYYY (e.g. "August 26, 2020")
  for (const m of normalized.matchAll(
    /\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/g
  )) {
    const month = MONTH_MAP[m[1].toLowerCase()];
    if (month) {
      const iso = makeIsoDate(Number(m[3]), month, Number(m[2]));
      if (iso) found.add(iso);
    }
  }

  return Array.from(found);
}

/**
 * Extract response period day counts (e.g. "within 15 days", "15 दिन के भीतर").
 */
export function extractResponseDays(text: string): number[] {
  if (!text) return [];
  const days = new Set<number>();

  // Explicit days/दिन phrase
  for (const m of text.matchAll(
    /\b(\d{1,4})\s*(?:working\s+|calendar\s+)?(?:days?|दिन|दिनों)\b/gi
  )) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 3650) days.add(n);
  }

  // "within 15" / "15 के भीतर" fallback if "days" split onto adjacent token
  for (const m of text.matchAll(/\bwithin\s+(\d{1,4})\b/gi)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 3650) days.add(n);
  }

  return Array.from(days);
}

/**
 * Extract numeric currency/monetary amounts after stripping dates and statutory section references.
 */
export function extractDecimalAmounts(text: string): number[] {
  if (!text) return [];
  const cleaned = text
    // Strip calendar dates so day/month/year numbers are never treated as rupee amounts
    .replace(/\b\d{1,4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{2,4}\b/g, " ")
    // Strip section/form codes like "u/s 46", "u/s 62", "GSTR-3B"
    .replace(/\bu\/s\s*\d+\b/gi, " ")
    .replace(/\bGSTR[-\s]*\d+[A-Z]?\b/gi, " ")
    // Strip Indian/English pincodes or standalone timestamps
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");

  const amounts: number[] = [];
  for (const m of cleaned.matchAll(/(?<!\d)(\d[\d,]*(?:\.\d{1,2})?)(?!\d)/g)) {
    const rawNum = m[1].replace(/,/g, "");
    const val = Number(rawNum);
    if (Number.isFinite(val)) {
      amounts.push(val);
    }
  }
  return amounts;
}

function normalizeForLineMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s*([/.\-:,])\s*/g, "$1")
    .replace(/[^\p{L}\p{N}/.\-:₹\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeNormalized(text: string): string[] {
  // Keep dates/decimals intact (split only on whitespace and trailing colons/commas)
  // so one date string cannot count as 3 separate token matches.
  return normalizeForLineMatch(text)
    .replace(/[:,]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length >= 2);
}

function isAlphabeticWord(token: string): boolean {
  return /[\p{L}]{2,}/u.test(token);
}

/**
 * Find the single best matching line (or adjacent line pair if wrapped) inside OCR text
 * corresponding to the AI's `source_line`. Never returns unrelated lines elsewhere in the document.
 */
export function findMatchingOcrLine(
  sourceLine: string,
  extractedText: string
): string | null {
  if (!sourceLine || sourceLine === NOT_FOUND || !extractedText.trim()) {
    return null;
  }

  const normSource = normalizeForLineMatch(sourceLine);
  if (!normSource) return null;

  const rawLines = extractedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return null;

  // Build candidate windows: individual lines plus 2-line wrapped joins
  const candidates: string[] = [...rawLines];
  for (let i = 0; i < rawLines.length - 1; i++) {
    candidates.push(`${rawLines[i]} ${rawLines[i + 1]}`);
  }

  // 1. Direct normalized substring match (prefer shortest exact line)
  let exactMatch: string | null = null;
  for (const cand of rawLines) {
    const normCand = normalizeForLineMatch(cand);
    if (normCand.includes(normSource) || normSource.includes(normCand)) {
      if (normCand.length >= 4 && (!exactMatch || cand.length < exactMatch.length)) {
        exactMatch = cand;
      }
    }
  }
  if (exactMatch) return exactMatch;

  for (const cand of candidates) {
    const normCand = normalizeForLineMatch(cand);
    if (normCand.includes(normSource)) {
      return cand;
    }
  }

  // 2. Token-overlap match to tolerate minor OCR typos on the same line (e.g. "Retum" vs "Return")
  const sourceTokens = tokenizeNormalized(sourceLine);
  if (sourceTokens.length === 0) return null;
  const sourceWords = sourceTokens.filter(isAlphabeticWord);

  let bestCand: string | null = null;
  let bestScore = 0;
  let bestMatchedCount = 0;
  let bestWordMatchedCount = 0;

  for (const cand of candidates) {
    const candTokens = new Set(tokenizeNormalized(cand));
    if (candTokens.size === 0) continue;

    let overlap = 0;
    let wordOverlap = 0;
    for (const tok of sourceTokens) {
      if (candTokens.has(tok)) {
        overlap++;
        if (isAlphabeticWord(tok)) {
          wordOverlap++;
        }
      }
    }
    const ratio = overlap / sourceTokens.length;
    if (ratio > bestScore) {
      bestScore = ratio;
      bestCand = cand;
      bestMatchedCount = overlap;
      bestWordMatchedCount = wordOverlap;
    }
  }

  // Require >= 50% overall token match, >= 2 tokens (unless single token),
  // AND at least one matching label word when the source line contains words.
  const minTokens = sourceTokens.length === 1 ? 1 : 2;
  const wordGuardOk = sourceWords.length === 0 || bestWordMatchedCount >= 1;
  if (bestCand && bestScore >= 0.5 && bestMatchedCount >= minTokens && wordGuardOk) {
    return bestCand;
  }

  return null;
}

function numbersMatch(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

export function verifyDateField(
  label: string,
  entry: LanguageIndependentDate | AdditionalDateEntry,
  extractedText: string,
  hasOcrText: boolean
): VerifiedDateField {
  const isoDate = entry.iso_date;
  const sourceLine = entry.source_line || NOT_FOUND;
  const displayValue =
    "display_value" in entry ? entry.display_value : (isoDate ?? NOT_FOUND);

  if (isoDate === null) {
    return {
      label,
      isoDate: null,
      displayValue: NOT_FOUND,
      sourceLine,
      matchedOcrLine: null,
      status: "not_found",
    };
  }

  if (!hasOcrText) {
    return {
      label,
      isoDate,
      displayValue,
      sourceLine,
      matchedOcrLine: null,
      status: "verification_unavailable",
    };
  }

  const datesInSourceLine = extractCalendarDates(sourceLine);
  const matchedOcrLine = findMatchingOcrLine(sourceLine, extractedText);
  const datesInOcrLine = matchedOcrLine ? extractCalendarDates(matchedOcrLine) : [];

  const sourceMatches = datesInSourceLine.includes(isoDate);
  const ocrLineMatches = datesInOcrLine.includes(isoDate);

  return {
    label,
    isoDate,
    displayValue,
    sourceLine,
    matchedOcrLine,
    status: sourceMatches && ocrLineMatches ? "verified" : "mismatch",
  };
}

export function verifyResponsePeriodField(
  entry: ResponsePeriod,
  extractedText: string,
  hasOcrText: boolean
): VerifiedResponsePeriodField {
  const days = entry.days;
  const sourceLine = entry.source_line || NOT_FOUND;

  if (days === null) {
    return {
      days: null,
      sourceLine,
      matchedOcrLine: null,
      status: "not_found",
    };
  }

  if (!hasOcrText) {
    return {
      days,
      sourceLine,
      matchedOcrLine: null,
      status: "verification_unavailable",
    };
  }

  const daysInSourceLine = extractResponseDays(sourceLine);
  const matchedOcrLine = findMatchingOcrLine(sourceLine, extractedText);
  const daysInOcrLine = matchedOcrLine ? extractResponseDays(matchedOcrLine) : [];

  const sourceMatches = daysInSourceLine.includes(days);
  const ocrLineMatches = daysInOcrLine.includes(days);

  return {
    days,
    sourceLine,
    matchedOcrLine,
    status: sourceMatches && ocrLineMatches ? "verified" : "mismatch",
  };
}

export function verifyAmountField(
  entry: AmountEntry,
  extractedText: string,
  hasOcrText: boolean
): VerifiedAmountField {
  const numericValue = entry.numeric_value;
  const sourceLine = entry.source_line || NOT_FOUND;

  if (numericValue === null) {
    return {
      label: entry.label,
      numericValue: null,
      currency: entry.currency,
      displayValue: entry.display_value || NOT_FOUND,
      sourceLine,
      matchedOcrLine: null,
      status: "not_found",
    };
  }

  if (!hasOcrText) {
    return {
      label: entry.label,
      numericValue,
      currency: entry.currency,
      displayValue: entry.display_value,
      sourceLine,
      matchedOcrLine: null,
      status: "verification_unavailable",
    };
  }

  const numsInSourceLine = extractDecimalAmounts(sourceLine);
  const matchedOcrLine = findMatchingOcrLine(sourceLine, extractedText);
  const numsInOcrLine = matchedOcrLine ? extractDecimalAmounts(matchedOcrLine) : [];

  const sourceMatches = numsInSourceLine.some((n) => numbersMatch(n, numericValue));
  const ocrLineMatches = numsInOcrLine.some((n) => numbersMatch(n, numericValue));

  return {
    label: entry.label,
    numericValue,
    currency: entry.currency,
    displayValue: entry.display_value,
    sourceLine,
    matchedOcrLine,
    status: sourceMatches && ocrLineMatches ? "verified" : "mismatch",
  };
}

/**
 * Independently verify every AI-extracted date, response period, and amount
 * against its exact cited source line inside the browser OCR/PDF extracted text.
 */
export function verifyExplanation(
  explanation: NoticeExplanation,
  extractedText: string
): VerificationReport {
  const hasOcrText = Boolean(extractedText && extractedText.trim().length > 0);

  const noticeDate = verifyDateField(
    "Notice Date",
    explanation.notice_date,
    extractedText,
    hasOcrText
  );
  const responsePeriod = verifyResponsePeriodField(
    explanation.response_period,
    extractedText,
    hasOcrText
  );
  const explicitDueDate = verifyDateField(
    "Explicit Due Date",
    explanation.explicit_due_date,
    extractedText,
    hasOcrText
  );
  const otherDates = explanation.other_dates.map((entry) =>
    verifyDateField(entry.label, entry, extractedText, hasOcrText)
  );
  const amounts = explanation.amounts.map((entry) =>
    verifyAmountField(entry, extractedText, hasOcrText)
  );

  const allStatuses = [
    noticeDate.status,
    responsePeriod.status,
    explicitDueDate.status,
    ...otherDates.map((d) => d.status),
    ...amounts.map((a) => a.status),
  ];

  const hasMismatches = allStatuses.includes("mismatch");

  const overallStatus = !hasOcrText
    ? "verification_unavailable"
    : hasMismatches
      ? "manual_review"
      : "verified";

  return {
    hasOcrText,
    noticeDate,
    responsePeriod,
    explicitDueDate,
    otherDates,
    amounts,
    hasMismatches,
    overallStatus,
  };
}
