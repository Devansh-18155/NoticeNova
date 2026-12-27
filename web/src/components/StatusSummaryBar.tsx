"use client";

import type { DeadlineCalculation } from "@/lib/deadline";
import type { UiCopy } from "@/lib/i18n";
import { maskSensitiveData } from "@/lib/masking";
import type { NoticeExplanation } from "@/lib/schema";
import type { VerificationReport } from "@/lib/verify";

interface StatusSummaryBarProps {
  explanation: NoticeExplanation | null;
  report: VerificationReport | null;
  deadline: DeadlineCalculation | null;
  copy: UiCopy;
}

type CellTone = "ok" | "warn" | "muted";

function toneClasses(tone: CellTone): { box: string; value: string } {
  if (tone === "ok") {
    return {
      box: "border-emerald-800/70 bg-emerald-950/30",
      value: "text-emerald-300",
    };
  }
  if (tone === "warn") {
    return {
      box: "border-amber-700/80 bg-amber-950/35",
      value: "text-amber-300",
    };
  }
  return {
    box: "border-zinc-800 bg-[#18181b]",
    value: "text-zinc-400",
  };
}

export function describeMismatchedFields(
  report: VerificationReport,
  copy: UiCopy
): string[] {
  const fields: string[] = [];
  if (report.noticeDate.status === "mismatch") fields.push(copy.fieldNameNoticeDate);
  if (report.responsePeriod.status === "mismatch") fields.push(copy.fieldNameResponsePeriod);
  if (report.explicitDueDate.status === "mismatch") fields.push(copy.fieldNameDueDate);
  if (report.otherDates.some((d) => d.status === "mismatch")) {
    fields.push(copy.fieldNameOtherDate);
  }
  if (report.amounts.some((a) => a.status === "mismatch")) {
    fields.push(copy.fieldNameAmount);
  }
  return fields;
}

export function StatusSummaryBar({
  explanation,
  report,
  deadline,
  copy,
}: StatusSummaryBarProps) {
  if (!explanation || !report) {
    const readyStyle = toneClasses("muted");
    return (
      <div
        className={`rounded-2xl border px-4 py-3 ${readyStyle.box}`}
        aria-label={copy.statusExtractionLbl}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold uppercase tracking-wider text-zinc-400">
            {copy.statusExtractionLbl}
          </span>
          <span className="font-medium text-zinc-200">{copy.statusReady}</span>
        </div>
      </div>
    );
  }

  const mismatchedFields = describeMismatchedFields(report, copy);

  const overallCell: { tone: CellTone; text: string } = (() => {
    if (report.overallStatus === "verification_unavailable") {
      return { tone: "warn", text: copy.statusUnavailable };
    }
    if (report.overallStatus === "manual_review") {
      const detail =
        mismatchedFields.length > 0
          ? copy.statusCheckPrefix.replace("{fields}", mismatchedFields.join(", "))
          : copy.statusManualReview;
      return { tone: "warn", text: `⚠ ${detail}` };
    }
    if (deadline?.isAssumption) {
      return { tone: "warn", text: `⚠ ${copy.statusConfirmDeadline}` };
    }
    return { tone: "ok", text: `✓ ${copy.statusVerified}` };
  })();

  const docCell: { tone: CellTone; text: string } =
    explanation.is_supported_document && explanation.document_type !== "Not found"
      ? {
          tone: "ok",
          text: maskSensitiveData(explanation.document_type).maskedText,
        }
      : { tone: "muted", text: copy.statusNotFound };

  const noticeDateCell: { tone: CellTone; text: string } =
    report.noticeDate.status === "verified"
      ? { tone: "ok", text: `✓ ${copy.statusTextMatched}` }
      : report.noticeDate.status === "mismatch"
        ? { tone: "warn", text: `⚠ ${copy.statusNeedsCheck}` }
        : report.noticeDate.status === "verification_unavailable"
          ? { tone: "warn", text: copy.statusUnavailable }
          : { tone: "muted", text: `— ${copy.statusNotFound}` };

  const deadlineCell: { tone: CellTone; text: string } = (() => {
    if (
      report.overallStatus === "verification_unavailable" &&
      (deadline?.deadlineIso || deadline?.daysWindow)
    ) {
      return { tone: "warn", text: copy.statusUnavailable };
    }
    if (deadline?.source === "explicit" && report.explicitDueDate.status === "verified") {
      return { tone: "ok", text: `✓ ${copy.statusTextMatched}` };
    }
    if (deadline?.source === "explicit" && report.explicitDueDate.status === "mismatch") {
      return { tone: "warn", text: `⚠ ${copy.statusNeedsCheck}` };
    }
    if (
      deadline?.source === "calculated_from_notice_date" ||
      deadline?.source === "relative_no_start_date" ||
      deadline?.source === "explicit"
    ) {
      return { tone: "warn", text: `⚠ ${copy.statusConfirmDeadline}` };
    }
    return { tone: "muted", text: `— ${copy.statusNotFound}` };
  })();

  const visibleAmounts = report.amounts.filter((a) => a.status !== "not_found");
  const amountCell: { tone: CellTone; text: string } =
    visibleAmounts.length === 0
      ? { tone: "muted", text: `— ${copy.statusNotFound}` }
      : report.overallStatus === "verification_unavailable"
        ? { tone: "warn", text: copy.statusUnavailable }
        : visibleAmounts.every((a) => a.status === "verified")
          ? { tone: "ok", text: `✓ ${copy.statusTextMatched}` }
          : { tone: "warn", text: `⚠ ${copy.statusNeedsCheck}` };

  const cards = [
    { label: copy.statusExtractionLbl, ...overallCell },
    { label: copy.statusDocTypeLbl, ...docCell },
    { label: copy.statusNoticeDateLbl, ...noticeDateCell },
    { label: copy.statusDeadlineLbl, ...deadlineCell },
    { label: copy.statusAmountLbl, ...amountCell },
  ];

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map((card, idx) => {
        const cls = toneClasses(card.tone);
        return (
          <div
            key={idx}
            className={`rounded-xl border px-3 py-2.5 ${cls.box} ${
              idx === 0 ? "col-span-2 sm:col-span-1" : ""
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">
              {card.label}
            </div>
            <div className={`mt-1 break-words text-xs font-semibold ${cls.value}`}>
              {card.text}
            </div>
          </div>
        );
      })}
    </div>
  );
}
