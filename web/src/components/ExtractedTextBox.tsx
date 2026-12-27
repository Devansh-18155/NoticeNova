"use client";

import { useState } from "react";
import type { OcrLanguageCode } from "@/lib/constants";
import type { UiCopy } from "@/lib/i18n";
import type { MaskingResult } from "@/lib/masking";
import type { BrowserExtractionResult, OcrProgressUpdate } from "@/lib/ocr";

interface ExtractedTextBoxProps {
  isExtracting: boolean;
  progress: OcrProgressUpdate | null;
  extraction: BrowserExtractionResult | null;
  extractionError: string | null;
  maskResult: MaskingResult;
  ocrLang: OcrLanguageCode;
  onChangeOcrLang: (nextLang: OcrLanguageCode) => void;
  copy: UiCopy;
}

export function ExtractedTextBox({
  isExtracting,
  progress,
  extraction,
  extractionError,
  maskResult,
  ocrLang,
  onChangeOcrLang,
  copy,
}: ExtractedTextBoxProps) {
  // Collapsed by default per Phase 4 UX rule
  const [isOpen, setIsOpen] = useState(false);

  const methodLabel = (() => {
    if (!extraction) return "";
    switch (extraction.method) {
      case "pypdf_js":
        return copy.methodPdfDigital;
      case "ocr_pdf":
        return copy.methodPdfOcr;
      case "mixed_pdf":
        return copy.methodPdfMixed;
      case "ocr_image":
        return copy.methodImageOcr;
    }
  })();

  const pct = progress ? Math.min(100, Math.max(0, Math.round(progress.progress * 100))) : 0;

  return (
    <div className="rounded-2xl border border-zinc-800 bg-[#18181b]">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-zinc-900/50 sm:px-5"
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            {copy.ocrSectionTitle}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-zinc-500">
            {isExtracting
              ? copy.ocrRunning
              : extraction
                ? `${copy.ocrDoneTitle} · ${copy.charsCount.replace(
                    "{count}",
                    String(maskResult.maskedText.length)
                  )} · ${(extraction.durationMs / 1000).toFixed(2)}s`
                : copy.ocrCollapsedHint}
          </div>
        </div>
        <span className="shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-300">
          {isOpen ? "▲" : "▼"}
        </span>
      </button>

      {isOpen && (
        <div className="space-y-3 border-t border-zinc-800 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-zinc-400">{copy.ocrLangModeLabel}</span>
            <div
              role="group"
              aria-label={copy.ocrLangModeLabel}
              className="inline-flex rounded-lg border border-zinc-800 bg-[#121214] p-0.5 text-[11px]"
            >
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => onChangeOcrLang("eng+hin")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  ocrLang === "eng+hin"
                    ? "bg-zinc-200 text-zinc-950"
                    : "text-zinc-400 hover:text-zinc-100"
                } disabled:opacity-50`}
              >
                {copy.ocrModeBilingual}
              </button>
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => onChangeOcrLang("eng")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  ocrLang === "eng"
                    ? "bg-zinc-200 text-zinc-950"
                    : "text-zinc-400 hover:text-zinc-100"
                } disabled:opacity-50`}
              >
                {copy.ocrModeEnglish}
              </button>
            </div>
          </div>

          {isExtracting && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span>{copy.ocrRunning}</span>
                <span>
                  {progress
                    ? copy.ocrProgressStage
                        .replace("{stage}", progress.stage)
                        .replace("{pct}", String(pct))
                    : "0%"}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-zinc-100 transition-all duration-150"
                  style={{ width: `${Math.max(8, pct)}%` }}
                />
              </div>
            </div>
          )}

          {extractionError && (
            <div
              role="alert"
              className="rounded-xl border border-red-900/70 bg-red-950/50 px-4 py-3 text-sm text-red-200"
            >
              {copy.ocrFailed} ({extractionError})
            </div>
          )}

          {extraction && !isExtracting && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#121214] px-3.5 py-2.5 text-xs">
                <span className="text-zinc-400">
                  {copy.methodLabel}:{" "}
                  <strong className="font-medium text-zinc-100">{methodLabel}</strong>
                  {extraction.ocrLangUsed ? ` · ${extraction.ocrLangUsed}` : ""}
                </span>
                <span className="text-zinc-400">
                  {copy.charsCount.replace(
                    "{count}",
                    String(maskResult.maskedText.length)
                  )}{" "}
                  · {copy.timeTakenLabel}:{" "}
                  <strong className="font-medium text-zinc-100">
                    {(extraction.durationMs / 1000).toFixed(2)}s
                  </strong>
                </span>
              </div>

              {extraction.preprocessInfo && (
                <div className="rounded-xl border border-zinc-800 bg-[#121214] px-3.5 py-2 text-xs text-zinc-400">
                  {copy.preprocessLabel}:{" "}
                  <span className="font-mono text-zinc-200">
                    {extraction.preprocessInfo}
                  </span>
                </div>
              )}

              {extraction.fallbackOcrPages.length > 0 && extraction.method !== "ocr_image" && (
                <div className="rounded-xl border border-sky-900/70 bg-sky-950/40 px-3.5 py-2.5 text-xs text-sky-200">
                  {copy.fallbackNotice.replace(
                    "{pages}",
                    extraction.fallbackOcrPages.join(", ")
                  )}
                </div>
              )}

              {maskResult.detectedTypes.length > 0 && (
                <div className="rounded-xl border border-amber-800/70 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-200">
                  {copy.maskedBanner.replace(
                    "{types}",
                    maskResult.detectedTypes.join(", ")
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="extracted-ocr-text"
                  className="mb-1.5 block text-xs font-medium text-zinc-400"
                >
                  {copy.extractedTextTitle}
                </label>
                <textarea
                  id="extracted-ocr-text"
                  readOnly
                  value={maskResult.maskedText || copy.extractedTextEmpty}
                  rows={12}
                  className="w-full resize-y rounded-xl border border-zinc-800 bg-[#121214] p-3 font-mono text-xs leading-relaxed text-zinc-100 focus:border-zinc-600 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
