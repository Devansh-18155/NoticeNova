"use client";

import { formatIsoToIndianDate, type DeadlineCalculation } from "@/lib/deadline";
import { maskExportText } from "@/lib/exportUtils";
import type { UiCopy } from "@/lib/i18n";
import type { NoticeExplanation } from "@/lib/schema";

interface PrintableSummarySheetProps {
  explanation: NoticeExplanation;
  deadline: DeadlineCalculation;
  verificationLabel: string;
  isVerified: boolean;
  copy: UiCopy;
}

/**
 * Clean light-paper print layout used when saving Hindi/Devanagari summaries as PDF
 * via the browser print dialog so Devanagari shaping remains 100% accurate.
 */
export function PrintableSummarySheet({
  explanation,
  deadline,
  verificationLabel,
  isVerified,
  copy,
}: PrintableSummarySheetProps) {
  const noticeDateStr = formatIsoToIndianDate(deadline.noticeDateIso) ?? copy.notFoundText;
  const responseStr =
    deadline.daysWindow !== null
      ? copy.daysUnit.replace("{days}", String(deadline.daysWindow))
      : copy.notFoundText;
  const deadlineStr = formatIsoToIndianDate(deadline.deadlineIso) ?? copy.notFoundText;

  return (
    <div className="hidden print:block bg-white p-8 text-zinc-900">
      <div className="border-b border-zinc-300 pb-4">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-black">{copy.printReportTitle}</h1>
          <span
            className={`rounded border px-3 py-1 text-xs font-bold ${
              isVerified
                ? "border-emerald-700 text-emerald-800"
                : "border-amber-700 text-amber-800"
            }`}
          >
            {copy.statusExtractionLbl}: {verificationLabel}
          </span>
        </div>
        <p className="mt-1 text-sm text-zinc-700">
          {copy.statusDocTypeLbl}: {maskExportText(explanation.document_type)}
        </p>
      </div>

      {deadline.isPast && deadlineStr !== copy.notFoundText && (
        <div className="mt-4 rounded border border-red-400 bg-red-50 p-3 text-xs text-red-900">
          <strong>{copy.passedDeadlineTitle}:</strong>{" "}
          {copy.passedDeadlineBody
            .replace("{date}", deadlineStr)
            .replace("{days}", String(deadline.daysOverdue ?? 0))}
        </div>
      )}

      <div className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-700">
          {copy.summaryTitle}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-black">
          {maskExportText(explanation.summary)}
        </p>
      </div>

      <div className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-700">
          {copy.actionStepsTitle}
        </h2>
        {explanation.action_steps.length > 0 ? (
          <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 text-sm text-black">
            {explanation.action_steps.map((step, idx) => (
              <li key={idx}>{maskExportText(step)}</li>
            ))}
          </ol>
        ) : (
          <p className="mt-1 text-sm text-zinc-700">{copy.notFoundText}</p>
        )}
      </div>

      <div className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-700">
          {copy.deadlineBoxTitle}
        </h2>
        <table className="mt-2 w-full border-collapse text-left text-xs">
          <tbody>
            <tr className="border border-zinc-300">
              <th className="w-1/3 bg-zinc-100 p-2 font-semibold">{copy.noticeDateLbl}</th>
              <td className="p-2">
                {noticeDateStr} ({copy.sourceLineLbl}:{" "}
                {maskExportText(explanation.notice_date.source_line)})
              </td>
            </tr>
            <tr className="border border-zinc-300">
              <th className="w-1/3 bg-zinc-100 p-2 font-semibold">{copy.responsePeriodLbl}</th>
              <td className="p-2">{responseStr}</td>
            </tr>
            <tr className="border border-zinc-300">
              <th className="w-1/3 bg-zinc-100 p-2 font-semibold">
                {deadline.source === "explicit"
                  ? copy.explicitDueDateLbl
                  : copy.calculatedDeadlineLbl}
              </th>
              <td className="p-2">
                {deadlineStr}
                {deadline.isAssumption ? ` (${copy.assumptionBadge})` : ""}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-700">
          {copy.amountsTitle}
        </h2>
        {explanation.amounts.length === 0 ? (
          <p className="mt-1 text-sm text-zinc-700">{copy.amountNotFound}</p>
        ) : (
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-black">
            {explanation.amounts.map((amt, idx) => (
              <li key={idx}>
                <strong>{maskExportText(amt.label)}:</strong>{" "}
                {maskExportText(amt.display_value)} ({copy.sourceLineLbl}:{" "}
                {maskExportText(amt.source_line)})
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-6 border-t border-zinc-300 pt-3 text-xs text-zinc-600">
        {copy.printDisclaimer}
      </p>
    </div>
  );
}
