"use client";

import { useState } from "react";
import type { DeadlineCalculation } from "@/lib/deadline";
import {
  buildEnglishPdfBytes,
  buildIcsReminder,
  buildPlainSummaryReport,
  canOfferIcsReminder,
  getPdfVerificationBadge,
  isValidFutureIcsDate,
  maskExportText,
  shouldUseBrowserPrintPdf,
} from "@/lib/exportUtils";
import type { AppLanguage, UiCopy } from "@/lib/i18n";
import type { NoticeExplanation } from "@/lib/schema";
import type { VerificationReport } from "@/lib/verify";

interface ExportToolbarProps {
  explanation: NoticeExplanation;
  report: VerificationReport;
  deadline: DeadlineCalculation;
  confirmed: boolean;
  onConfirmedChange: (checked: boolean) => void;
  language: AppLanguage;
  copy: UiCopy;
}

export function ExportToolbar({
  explanation,
  report,
  deadline,
  confirmed,
  onConfirmedChange,
  language,
  copy,
}: ExportToolbarProps) {
  const showCalendarBox = canOfferIcsReminder(deadline);
  const [selectedDate, setSelectedDate] = useState<string>(
    deadline.deadlineIso ?? ""
  );
  const [reminderTitle, setReminderTitle] = useState<string>(() => {
    const cleanType = maskExportText(explanation.document_type);
    return cleanType && cleanType !== "Not found"
      ? `NoticeSaathi: ${cleanType}`
      : "NoticeSaathi Reminder";
  });
  const [copied, setCopied] = useState(false);
  const [showCopyPreview, setShowCopyPreview] = useState(false);

  if (!explanation.is_supported_document) {
    return null;
  }

  const badge = getPdfVerificationBadge(report, deadline, confirmed, copy);
  const usePrintDialog = shouldUseBrowserPrintPdf(language, explanation);

  const plainSummary = buildPlainSummaryReport({
    explanation,
    report,
    deadline,
    verificationLabel: badge.label,
    language,
    copy,
  });

  const handleDownloadPdf = () => {
    if (usePrintDialog) {
      if (typeof window !== "undefined" && typeof window.print === "function") {
        window.print();
      }
      return;
    }

    const pdfBytes = buildEnglishPdfBytes({
      explanation,
      deadline,
      verificationLabel: badge.label,
      selectedDateIso: showCalendarBox ? selectedDate : deadline.deadlineIso,
      reminderTitle: showCalendarBox ? reminderTitle : undefined,
    });
    const blob = new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const suffix = (showCalendarBox ? selectedDate : deadline.deadlineIso) || "summary";
    link.href = url;
    link.download = `noticesaathi_summary_${suffix}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(plainSummary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setShowCopyPreview(true);
    }
  };

  const handleDownloadIcs = () => {
    if (!showCalendarBox || !confirmed || !isValidFutureIcsDate(selectedDate)) {
      return;
    }
    const ics = buildIcsReminder({
      deadlineIso: selectedDate,
      title: reminderTitle,
      description: explanation.summary,
    });
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `noticesaathi_reminder_${selectedDate}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const icsButtonEnabled =
    showCalendarBox && confirmed && isValidFutureIcsDate(selectedDate);

  return (
    <div className="rounded-2xl border border-zinc-800 bg-[#18181b] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
          {copy.exportTitle}
        </h2>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
            badge.verified
              ? "border-emerald-800/70 bg-emerald-950/60 text-emerald-300"
              : "border-amber-700/80 bg-amber-950/60 text-amber-300"
          }`}
        >
          {badge.label}
        </span>
      </div>

      {/* Primary PDF Export + Copy Summary (WhatsApp intentionally omitted) */}
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <button
          type="button"
          onClick={handleDownloadPdf}
          className="min-h-[42px] flex-1 rounded-xl bg-zinc-100 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-white"
        >
          ⬇{" "}
          {(usePrintDialog ? copy.exportPrintPdfBtn : copy.exportPdfBtn).replace(
            "{status}",
            badge.label
          )}
        </button>

        <button
          type="button"
          onClick={handleCopySummary}
          className="min-h-[42px] rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100 transition hover:bg-zinc-800"
        >
          {copied ? `✓ ${copy.exportCopiedMsg}` : copy.exportCopyBtn}
        </button>
      </div>

      {usePrintDialog && (
        <p className="mt-2 text-xs text-zinc-400">{copy.exportPrintHintHindi}</p>
      )}

      {showCopyPreview && (
        <textarea
          readOnly
          rows={8}
          value={plainSummary}
          className="mt-3 w-full rounded-xl border border-zinc-800 bg-[#121214] p-3 font-mono text-xs text-zinc-200"
        />
      )}

      {/* Calendar reminder (.ics) — shown ONLY for a future deadline */}
      <div className="mt-4 border-t border-zinc-800 pt-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          {copy.exportIcsSectionTitle}
        </div>

        {!showCalendarBox ? (
          <p className="mt-2 text-xs text-zinc-400">
            {deadline.isPast
              ? copy.exportIcsHiddenNotePassed
              : copy.exportIcsHiddenNoteUnknown}
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ics-deadline-date"
                  className="mb-1 block text-xs text-zinc-400"
                >
                  {copy.exportIcsDateLabel}
                </label>
                <input
                  id="ics-deadline-date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-[#121214] px-3 py-2 text-xs text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="ics-reminder-title"
                  className="mb-1 block text-xs text-zinc-400"
                >
                  {copy.exportIcsTitleLabel}
                </label>
                <input
                  id="ics-reminder-title"
                  type="text"
                  value={reminderTitle}
                  onChange={(e) => setReminderTitle(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-[#121214] px-3 py-2 text-xs text-zinc-100"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-zinc-300">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => onConfirmedChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-700 bg-zinc-900 accent-zinc-100"
              />
              <span>{copy.exportIcsConfirmLabel}</span>
            </label>

            <button
              type="button"
              disabled={!icsButtonEnabled}
              onClick={handleDownloadIcs}
              className="min-h-[40px] w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
            >
              📅 {copy.exportIcsBtn}
            </button>

            {!icsButtonEnabled && (
              <p className="text-[11px] text-zinc-400">
                {copy.exportIcsDisabledHint}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
