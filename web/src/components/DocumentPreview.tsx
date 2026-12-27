"use client";

import { useState } from "react";
import type { UiCopy } from "@/lib/i18n";
import { maskSensitiveData } from "@/lib/masking";
import type { ImageQualityResult } from "@/lib/quality";
import { formatFileSize, type FileValidationResult } from "@/lib/validateFile";

interface DocumentPreviewProps {
  filename: string;
  validation: FileValidationResult;
  previewUrls: string[];
  quality: ImageQualityResult | null;
  consentAccepted: boolean;
  onConsentChange: (checked: boolean) => void;
  canExplain: boolean;
  isExplaining: boolean;
  hasExplanation: boolean;
  onExplainClick: () => void;
  copy: UiCopy;
}

const ZOOM_LEVELS = [75, 100, 125, 150, 200];

export function DocumentPreview({
  filename,
  validation,
  previewUrls,
  quality,
  consentAccepted,
  onConsentChange,
  canExplain,
  isExplaining,
  hasExplanation,
  onExplainClick,
  copy,
}: DocumentPreviewProps) {
  const [zoomPct, setZoomPct] = useState(100);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  const safeFilename = maskSensitiveData(filename).maskedText;
  const totalPages = Math.max(1, validation.pageCount, previewUrls.length);
  const clampedPage = Math.min(Math.max(1, currentPage), totalPages);
  const activeUrl = previewUrls[clampedPage - 1] ?? previewUrls[0] ?? null;

  const pageText = copy.pageLabel
    .replace("{curr}", String(clampedPage))
    .replace("{total}", String(totalPages));

  const formatText =
    validation.fileType === "pdf"
      ? `PDF (${validation.pageCount})`
      : "JPG / PNG";

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-zinc-800 bg-[#18181b] p-4">
        <div className="mb-3">
          <div className="truncate text-xs uppercase tracking-wider text-zinc-500">
            {copy.previewTitle}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
            {safeFilename}
          </div>
        </div>

        <div className="mb-3 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              const idx = ZOOM_LEVELS.indexOf(zoomPct);
              const nextIdx = Math.max(0, (idx === -1 ? 1 : idx) - 1);
              setZoomPct(ZOOM_LEVELS[nextIdx]);
            }}
            disabled={zoomPct <= ZOOM_LEVELS[0]}
            className="min-h-[40px] rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-2 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            {copy.zoomOut}
          </button>
          <button
            type="button"
            onClick={() => {
              const idx = ZOOM_LEVELS.indexOf(zoomPct);
              const nextIdx = Math.min(ZOOM_LEVELS.length - 1, (idx === -1 ? 1 : idx) + 1);
              setZoomPct(ZOOM_LEVELS[nextIdx]);
            }}
            disabled={zoomPct >= ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
            className="min-h-[40px] rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-2 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            {copy.zoomIn}
          </button>
          <button
            type="button"
            onClick={() => setRotationDeg((deg) => (deg + 90) % 360)}
            className="min-h-[40px] rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            ↻ {copy.rotate}
          </button>
        </div>

        <div className="mb-3 flex items-center justify-between text-xs text-zinc-400">
          <span>
            {pageText} · {zoomPct}% · {rotationDeg}°
          </span>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={clampedPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="min-h-[32px] min-w-[32px] rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
              >
                ◀
              </button>
              <button
                type="button"
                disabled={clampedPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[32px] min-w-[32px] rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
              >
                ▶
              </button>
            </div>
          )}
        </div>

        <div className="flex min-h-[220px] max-h-[340px] items-center justify-center overflow-auto rounded-xl border border-zinc-800 bg-[#121214] p-3 sm:max-h-[460px]">
          {activeUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeUrl}
              alt={`${safeFilename} — ${pageText}`}
              style={{
                width: `${zoomPct}%`,
                transform: `rotate(${rotationDeg}deg)`,
                transformOrigin: "center center",
              }}
              className="max-w-none rounded object-contain transition-transform duration-150"
            />
          ) : (
            <span className="text-xs text-zinc-500">{copy.renderingPreview}</span>
          )}
        </div>

        {quality && !quality.isOk && (
          <div className="mt-3 rounded-xl border border-amber-800/70 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-200">
            <div className="font-semibold">{copy.qualityWarningTitle}</div>
            <p className="mt-0.5">
              {quality.isTooDark && quality.isBlurry
                ? copy.qualityBoth
                : quality.isTooDark
                  ? copy.qualityDark
                  : copy.qualityBlurry}
            </p>
            <p className="mt-1 text-[11px] text-amber-300/80">
              {copy.qualityMetricsLabel
                .replace("{brightness}", String(quality.brightness))
                .replace("{sharpness}", String(quality.sharpnessScore))}
            </p>
          </div>
        )}

        <div className="mt-4 space-y-3 border-t border-zinc-800 pt-3.5">
          <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-zinc-300">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => onConsentChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-700 bg-zinc-900 accent-zinc-100"
            />
            <span>{copy.consentLabel}</span>
          </label>

          <button
            type="button"
            disabled={!consentAccepted || !canExplain || isExplaining}
            onClick={onExplainClick}
            className="min-h-[42px] w-full rounded-xl bg-zinc-100 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isExplaining
              ? copy.explainingSpinner
              : hasExplanation
                ? copy.reExplainButton
                : copy.explainButton}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-[#18181b] p-4">
        <div className="mb-2.5 text-xs font-medium uppercase tracking-wider text-zinc-500">
          {copy.detailsTitle}
        </div>
        <dl className="space-y-2 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-zinc-400">{copy.formatLabel}</dt>
            <dd className="font-medium text-zinc-200">{formatText}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-zinc-400">{copy.sizeLabel}</dt>
            <dd className="font-medium text-zinc-200">{formatFileSize(validation.sizeBytes)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-zinc-400">{copy.pagesLabel}</dt>
            <dd className="font-medium text-zinc-200">{validation.pageCount}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-zinc-400">{copy.storageLabel}</dt>
            <dd className="font-medium text-zinc-200">{copy.storageValue}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
