"use client";

import { useRef, useState, type DragEvent } from "react";
import type { UiCopy } from "@/lib/i18n";

export interface SampleSpec {
  filename: string;
  labelKey: "sampleGst" | "sampleBill" | "sampleLicence";
}

export const SAMPLE_FILES: SampleSpec[] = [
  { filename: "sample_gst_notice.pdf", labelKey: "sampleGst" },
  { filename: "sample_electricity_bill.pdf", labelKey: "sampleBill" },
  { filename: "sample_shop_licence.pdf", labelKey: "sampleLicence" },
];

interface UploadHeroProps {
  copy: UiCopy;
  errorMessage: string | null;
  busy: boolean;
  onSelectFile: (file: File) => void;
  onSelectSample: (filename: string) => void;
}

export function UploadHero({
  copy,
  errorMessage,
  busy,
  onSelectFile,
  onSelectSample,
}: UploadHeroProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (busy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(file);
    }
  };

  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      <div className="text-center">
        <p className="mb-3 text-xs font-medium uppercase tracking-widest text-zinc-400">
          {copy.heroEyebrow}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-100 sm:text-5xl">
          {copy.heroTitleStart}
          <span className="font-serif font-normal italic text-zinc-300">
            {copy.heroTitleHighlight}
          </span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base">
          {copy.heroSubtitle}
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`mt-8 rounded-2xl border p-6 transition sm:p-8 ${
          isDragging
            ? "border-zinc-400 bg-zinc-900"
            : "border-zinc-800 bg-[#18181b]"
        }`}
      >
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-[#121214] px-4 py-10 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-lg text-zinc-200">
            ↑
          </div>
          <p className="text-base font-medium text-zinc-100">{copy.dropTitle}</p>
          <p className="mt-1 text-xs text-zinc-400">{copy.dropSubtitle}</p>

          <input
            ref={inputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
            data-testid="file-upload-input"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onSelectFile(file);
              }
              e.target.value = "";
            }}
          />

          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="mt-5 rounded-lg bg-zinc-100 px-5 py-2.5 text-sm font-medium text-zinc-950 transition hover:bg-white disabled:opacity-50"
          >
            {copy.dropButton}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
          <span>{copy.storageValue}</span>
          <span>{copy.limitsNote}</span>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-900/70 bg-red-950/50 px-4 py-3 text-sm text-red-200"
        >
          {errorMessage}
        </div>
      )}

      <div className="mt-5 rounded-xl border border-zinc-800/80 bg-[#18181b]/70 px-4 py-3 text-xs leading-relaxed text-zinc-400">
        <strong className="font-semibold text-zinc-200">{copy.safetyTitle}:</strong>{" "}
        {copy.safetyBody}
      </div>

      <div className="mt-6">
        <p className="mb-2.5 text-xs font-medium uppercase tracking-wider text-zinc-500">
          {copy.trySampleTitle}
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {SAMPLE_FILES.map((sample) => (
            <button
              key={sample.filename}
              type="button"
              disabled={busy}
              onClick={() => onSelectSample(sample.filename)}
              className="min-h-[42px] rounded-lg border border-zinc-800 bg-[#18181b] px-3 py-2.5 text-left text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-900 disabled:opacity-50"
            >
              📄 {copy[sample.labelKey]}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
