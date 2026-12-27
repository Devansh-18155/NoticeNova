import { calculateDeadline } from "./deadline";
import { NOT_FOUND, type NoticeExplanation } from "./schema";
import {
  extractCalendarDates,
  extractDecimalAmounts,
  verifyExplanation,
} from "./verify";

export interface ExpectedSampleRow {
  filename: string;
  expected_document_type: string;
  expected_deadline: string;
  expected_amount: string;
  notes: string;
}

export type EvaluationOutcome = "correct" | "wrong" | "unclear";

export interface SampleEvaluation {
  filename: string;
  outcome: EvaluationOutcome;
  details: string;
}

export function parseExpectedResultsCsv(csvText: string): ExpectedSampleRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cols = line.split(",");
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = (cols[i] ?? "").trim();
    });
    return {
      filename: row.filename ?? "",
      expected_document_type: row.expected_document_type ?? "",
      expected_deadline: row.expected_deadline ?? "",
      expected_amount: row.expected_amount ?? "",
      notes: row.notes ?? "",
    };
  });
}

function docTypeMatches(expectedDocType: string, actualDocType: string): boolean {
  if (!expectedDocType) return true;
  const exp = expectedDocType.trim().toLowerCase();
  const act = actualDocType.trim().toLowerCase();
  if (act.includes(exp)) return true;

  // Allow common Notice/Letter phrasing equivalence for Shop Licence samples
  if (exp.includes("shop licence") && act.includes("shop licence")) {
    return true;
  }
  if (
    exp.includes("gst notice") &&
    (act.includes("gst") || act.includes("goods and services tax"))
  ) {
    return true;
  }
  return false;
}

export function evaluatePrediction(params: {
  filename: string;
  expectedDocType: string;
  expectedDeadline: string;
  expectedAmount: string;
  explanation: NoticeExplanation;
  extractedText: string;
}): SampleEvaluation {
  const {
    filename,
    expectedDocType,
    expectedDeadline,
    expectedAmount,
    explanation,
    extractedText,
  } = params;

  const report = verifyExplanation(explanation, extractedText);
  const deadline = calculateDeadline(explanation);

  const reasons: string[] = [];
  let unclear = false;

  if (!docTypeMatches(expectedDocType, explanation.document_type)) {
    reasons.push(`doc_type='${explanation.document_type}' != '${expectedDocType}'`);
  }

  if (expectedDeadline && expectedDeadline.toLowerCase() !== NOT_FOUND.toLowerCase()) {
    const expectedDates = new Set(extractCalendarDates(expectedDeadline));
    const actualDates = new Set<string>();
    if (deadline.deadlineIso) actualDates.add(deadline.deadlineIso);
    if (explanation.explicit_due_date.iso_date) {
      actualDates.add(explanation.explicit_due_date.iso_date);
    }
    for (const d of explanation.other_dates) {
      if (d.iso_date) actualDates.add(d.iso_date);
    }

    if (actualDates.size === 0) {
      unclear = true;
      reasons.push("deadline missing");
    } else {
      const hasMatch = Array.from(expectedDates).some((d) => actualDates.has(d));
      if (!hasMatch) {
        reasons.push(
          `deadline mismatch (got ${Array.from(actualDates).sort().join(", ")})`
        );
      }
    }
  }

  if (expectedAmount && expectedAmount.toLowerCase() !== NOT_FOUND.toLowerCase()) {
    const expectedNums = extractDecimalAmounts(expectedAmount);
    const actualNums = new Set<number>();
    for (const amt of report.amounts) {
      if (amt.numericValue !== null) {
        actualNums.add(amt.numericValue);
      }
    }

    if (actualNums.size === 0) {
      unclear = true;
      reasons.push("amount missing");
    } else {
      const allMatched = expectedNums.every((expNum) =>
        Array.from(actualNums).some((actNum) => Math.abs(actNum - expNum) < 0.005)
      );
      if (!allMatched) {
        reasons.push(
          `amount mismatch (got ${Array.from(actualNums).sort((a, b) => a - b).join(", ")})`
        );
      }
    }
  }

  if (reasons.length === 0) {
    return {
      filename,
      outcome: "correct",
      details: `all expected fields matched (verification=${report.overallStatus})`,
    };
  }
  if (unclear && reasons.length === 1) {
    return {
      filename,
      outcome: "unclear",
      details: reasons.join("; "),
    };
  }
  return {
    filename,
    outcome: "wrong",
    details: reasons.join("; "),
  };
}
