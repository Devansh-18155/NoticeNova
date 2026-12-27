"use client";

import {
  formatIsoToIndianDate,
  type DeadlineCalculation,
} from "@/lib/deadline";
import type { UiCopy } from "@/lib/i18n";
import { maskSensitiveData } from "@/lib/masking";
import type { NoticeExplanation } from "@/lib/schema";
import type {
  FieldVerificationStatus,
  VerificationReport,
} from "@/lib/verify";

interface AnalysisPanelProps {
  explanation: NoticeExplanation | null;
  hasOtherLanguageExplanation: boolean;
  report: VerificationReport | null;
  deadline: DeadlineCalculation | null;
  model: string | null;
  durationMs: number | null;
  payloadInfo: string | null;
  isExplaining: boolean;
  consentAccepted: boolean;
  errorMessage: string | null;
  onExplainInCurrentLanguage: () => void;
  copy: UiCopy;
}

function safeMask(text: string | null | undefined): string {
  if (!text) return "";
  return maskSensitiveData(text).maskedText;
}

function formatDisplayDateValue(
  isoDate: string | null,
  fallbackDisplay: string | null | undefined,
  copy: UiCopy
): string {
  if (isoDate) {
    return formatIsoToIndianDate(isoDate) ?? copy.notFoundText;
  }
  const clean = safeMask(fallbackDisplay);
  if (!clean || clean === "Not found") {
    return copy.notFoundText;
  }
  return clean;
}

function StatusPill({
  status,
  copy,
}: {
  status: FieldVerificationStatus;
  copy: UiCopy;
}) {
  if (status === "verified") {
    return (
      <span className="inline-block rounded-full border border-emerald-800/70 bg-emerald-950/60 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
        ✓ {copy.verifiedBadge}
      </span>
    );
  }
  if (status === "mismatch") {
    return (
      <span className="inline-block rounded-full border border-amber-700/80 bg-amber-950/60 px-2 py-0.5 text-[11px] font-medium text-amber-300">
        ⚠ {copy.mismatchBadge}
      </span>
    );
  }
  if (status === "verification_unavailable") {
    return (
      <span className="inline-block rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
        {copy.verificationUnavailableText}
      </span>
    );
  }
  return (
    <span className="inline-block rounded-full border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 text-[11px] text-zinc-400">
      {copy.notFoundText}
    </span>
  );
}

export function AnalysisPanel({
  explanation,
  hasOtherLanguageExplanation,
  report,
  deadline,
  model,
  durationMs,
  payloadInfo,
  isExplaining,
  consentAccepted,
  errorMessage,
  onExplainInCurrentLanguage,
  copy,
}: AnalysisPanelProps) {
  const formattedDeadline = deadline?.deadlineIso
    ? formatIsoToIndianDate(deadline.deadlineIso)
    : null;
  const formattedNoticeDate = deadline?.noticeDateIso
    ? formatIsoToIndianDate(deadline.noticeDateIso)
    : null;
  const formattedExplicitDue = explanation?.explicit_due_date.iso_date
    ? formatIsoToIndianDate(explanation.explicit_due_date.iso_date)
    : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-zinc-800 bg-[#18181b] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
            {copy.aiSectionTitle}
          </h2>
          <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[11px] text-zinc-300">
            {copy.notLegalAdvice}
          </span>
        </div>

        {isExplaining && (
          <div className="mt-4 rounded-xl border border-zinc-800 bg-[#121214] px-4 py-3 text-sm text-zinc-200">
            {copy.explainingSpinner}
          </div>
        )}

        {errorMessage && !isExplaining && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-900/70 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            {safeMask(errorMessage)}
          </div>
        )}

        {!explanation && !isExplaining && !errorMessage && (
          <div className="mt-4 rounded-xl border border-zinc-800 bg-[#121214] p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              {copy.aiReadyTitle}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              {hasOtherLanguageExplanation
                ? copy.switchLangExplainHint
                : copy.aiReadyHint}
            </p>
            {hasOtherLanguageExplanation && consentAccepted && (
              <button
                type="button"
                onClick={onExplainInCurrentLanguage}
                className="mt-3 rounded-lg bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
              >
                {copy.explainInCurrentLangBtn}
              </button>
            )}
          </div>
        )}

        {explanation && !isExplaining && (
          <div className="mt-4 space-y-4">
            {/* Compact model metadata strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#121214] px-3.5 py-2 text-xs text-zinc-400">
              <span>
                {copy.aiModelTag}:{" "}
                <strong className="font-medium text-zinc-100">{model}</strong>
                {durationMs !== null
                  ? ` · ${(durationMs / 1000).toFixed(2)}s`
                  : ""}
              </span>
              {payloadInfo && <span>{payloadInfo}</span>}
            </div>

            {/* Passed-deadline warning placed near the top */}
            {explanation.is_supported_document &&
              deadline?.isPast &&
              formattedDeadline && (
                <div
                  role="status"
                  className="rounded-xl border border-red-800/80 bg-red-950/45 px-4 py-3 text-xs leading-relaxed text-red-200"
                >
                  <div className="font-semibold text-red-100">
                    ⚠ {copy.passedDeadlineTitle}
                  </div>
                  <p className="mt-1">
                    {copy.passedDeadlineBody
                      .replace("{date}", formattedDeadline)
                      .replace("{days}", String(deadline.daysOverdue ?? 0))}
                  </p>
                </div>
              )}

            {/* OCR unavailable or verification mismatch alerts */}
            {explanation.is_supported_document &&
              report?.overallStatus === "verification_unavailable" && (
                <div className="rounded-xl border border-zinc-700 bg-zinc-900/90 px-4 py-3 text-xs leading-relaxed text-zinc-200">
                  {copy.verificationUnavailableBanner}
                </div>
              )}

            {explanation.is_supported_document &&
              report?.overallStatus === "manual_review" && (
                <div className="rounded-xl border border-amber-800/80 bg-amber-950/40 px-4 py-3 text-xs leading-relaxed text-amber-200">
                  {copy.mismatchBanner}
                </div>
              )}

            {/* Unsupported document state */}
            {!explanation.is_supported_document ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-red-900/70 bg-red-950/40 p-4 text-sm text-red-200">
                  <div className="font-semibold">{copy.unsupportedDocTitle}</div>
                  <p className="mt-1 text-xs leading-relaxed text-red-200/90">
                    {copy.unsupportedDocBody}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-[#121214] p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {copy.summaryTitle}
                  </div>
                  <p className="mt-1.5 break-words text-sm leading-relaxed text-zinc-200">
                    {safeMask(explanation.summary)}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* 1. Summary card */}
                <div className="rounded-xl border border-zinc-800 bg-[#121214] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      {copy.summaryTitle}
                    </span>
                    <span className="text-xs font-medium text-zinc-300">
                      {safeMask(explanation.document_type)}
                    </span>
                  </div>
                  <p className="mt-2 break-words text-sm leading-relaxed text-zinc-100">
                    {safeMask(explanation.summary)}
                  </p>
                </div>

                {/* 2. Action Checklist */}
                <div className="rounded-xl border border-zinc-800 bg-[#121214] p-4">
                  <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {copy.actionStepsTitle}
                  </div>
                  {explanation.action_steps.length > 0 ? (
                    <ol className="space-y-2">
                      {explanation.action_steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex gap-2.5 rounded-lg border border-zinc-800/80 bg-[#18181b] px-3 py-2.5 text-xs leading-relaxed text-zinc-200"
                        >
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-semibold text-zinc-200">
                            {idx + 1}
                          </span>
                          <span className="break-words">{safeMask(step)}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-xs text-zinc-400">{copy.notFoundText}</p>
                  )}
                </div>

                {/* 3. Deadline Breakdown box (all dates formatted as DD/MM/YYYY) */}
                <div className="rounded-xl border border-zinc-800 bg-[#121214] p-4">
                  <div className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {copy.deadlineBoxTitle}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {/* Notice Date */}
                    <div className="rounded-lg border border-zinc-800 bg-[#18181b] p-3">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                        {copy.noticeDateLbl}
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                        {formattedNoticeDate ?? copy.notFoundText}
                      </div>
                      <div className="mt-1.5">
                        {report && (
                          <StatusPill status={report.noticeDate.status} copy={copy} />
                        )}
                      </div>
                      <div className="mt-2 break-words text-[11px] text-zinc-400">
                        {copy.sourceLineLbl}:{" "}
                        {safeMask(explanation.notice_date.source_line)}
                      </div>
                      {report?.noticeDate.matchedOcrLine && (
                        <div className="mt-1 break-words text-[11px] text-zinc-500">
                          {copy.matchedOcrLineLbl}:{" "}
                          {safeMask(report.noticeDate.matchedOcrLine)}
                        </div>
                      )}
                    </div>

                    {/* Response Period */}
                    <div className="rounded-lg border border-zinc-800 bg-[#18181b] p-3">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                        {copy.responsePeriodLbl}
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                        {explanation.response_period.days !== null
                          ? copy.daysUnit.replace(
                              "{days}",
                              String(explanation.response_period.days)
                            )
                          : copy.notFoundText}
                      </div>
                      <div className="mt-1.5">
                        {report && (
                          <StatusPill
                            status={report.responsePeriod.status}
                            copy={copy}
                          />
                        )}
                      </div>
                      <div className="mt-2 break-words text-[11px] text-zinc-400">
                        {copy.sourceLineLbl}:{" "}
                        {safeMask(explanation.response_period.source_line)}
                      </div>
                      {report?.responsePeriod.matchedOcrLine && (
                        <div className="mt-1 break-words text-[11px] text-zinc-500">
                          {copy.matchedOcrLineLbl}:{" "}
                          {safeMask(report.responsePeriod.matchedOcrLine)}
                        </div>
                      )}
                    </div>

                    {/* Calculated / Explicit Deadline */}
                    <div className="rounded-lg border border-zinc-800 bg-[#18181b] p-3">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                        {deadline?.source === "explicit"
                          ? copy.explicitDueDateLbl
                          : copy.calculatedDeadlineLbl}
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                        {formattedDeadline ?? "—"}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {deadline?.source === "explicit" && report && (
                          <StatusPill
                            status={report.explicitDueDate.status}
                            copy={copy}
                          />
                        )}
                        {deadline?.isAssumption && (
                          <span className="inline-block rounded-full border border-amber-700/80 bg-amber-950/60 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                            {copy.assumptionBadge}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 break-words text-[11px] text-zinc-400">
                        {deadline?.source === "explicit" && formattedExplicitDue
                          ? `${copy.sourceLineLbl}: ${safeMask(
                              explanation.explicit_due_date.source_line
                            )}`
                          : deadline?.assumptionKey === "calculated_from_notice" &&
                              deadline.daysWindow &&
                              formattedNoticeDate
                            ? copy.assumptionNote
                                .replace("{days}", String(deadline.daysWindow))
                                .replace("{date}", formattedNoticeDate)
                            : deadline?.assumptionKey ===
                                  "relative_missing_start" && deadline.daysWindow
                              ? copy.relativeMissingStartNote.replace(
                                  "{days}",
                                  String(deadline.daysWindow)
                                )
                              : copy.unknownDeadlineEmpty}
                      </div>
                    </div>
                  </div>

                  {/* Other distinct dates (all DD/MM/YYYY) */}
                  {explanation.other_dates.length > 0 && (
                    <div className="mt-3 border-t border-zinc-800 pt-3">
                      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        {copy.otherDatesLbl}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {explanation.other_dates.map((d, idx) => {
                          const vDate = report?.otherDates[idx];
                          return (
                            <div
                              key={idx}
                              className="rounded-lg border border-zinc-800 bg-[#18181b] p-2.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-medium text-zinc-300">
                                  {safeMask(d.label)}
                                </span>
                                {vDate && (
                                  <StatusPill status={vDate.status} copy={copy} />
                                )}
                              </div>
                              <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                                {formatDisplayDateValue(
                                  d.iso_date,
                                  d.display_value,
                                  copy
                                )}
                              </div>
                              <div className="mt-1 break-words text-[11px] text-zinc-400">
                                {copy.sourceLineLbl}: {safeMask(d.source_line)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 4. Dedicated Amounts Card (shows "Not found" if none) */}
                <div className="rounded-xl border border-zinc-800 bg-[#121214] p-4">
                  <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {copy.amountsTitle}
                  </div>
                  {explanation.amounts.length === 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#18181b] px-3.5 py-3 text-xs">
                      <span className="font-medium text-zinc-300">
                        {copy.amountNotFound}
                      </span>
                      <StatusPill status="not_found" copy={copy} />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {explanation.amounts.map((amt, idx) => {
                        const verifiedAmt = report?.amounts[idx];
                        const displayAmt =
                          amt.display_value && amt.display_value !== "Not found"
                            ? safeMask(amt.display_value)
                            : amt.numeric_value !== null
                              ? `${amt.currency} ${amt.numeric_value}`
                              : copy.amountNotFound;
                        return (
                          <div
                            key={idx}
                            className="rounded-lg border border-zinc-800 bg-[#18181b] p-3 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-medium text-zinc-300">
                                {safeMask(amt.label)}
                              </span>
                              {verifiedAmt && (
                                <StatusPill
                                  status={verifiedAmt.status}
                                  copy={copy}
                                />
                              )}
                            </div>
                            <div className="mt-1 break-words font-mono text-sm font-semibold text-zinc-100">
                              {displayAmt}
                            </div>
                            <div className="mt-1.5 break-words text-[11px] text-zinc-400">
                              {copy.sourceLineLbl}: {safeMask(amt.source_line)}
                            </div>
                            {verifiedAmt?.matchedOcrLine && (
                              <div className="mt-1 break-words text-[11px] text-zinc-500">
                                {copy.matchedOcrLineLbl}:{" "}
                                {safeMask(verifiedAmt.matchedOcrLine)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
