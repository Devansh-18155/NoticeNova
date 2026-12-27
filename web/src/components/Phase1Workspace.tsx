"use client";

import { useEffect, useState } from "react";
import { AnalysisPanel } from "./AnalysisPanel";
import { DocumentPreview } from "./DocumentPreview";
import { ExportToolbar } from "./ExportToolbar";
import { ExtractedTextBox } from "./ExtractedTextBox";
import { Header } from "./Header";
import { PrintableSummarySheet } from "./PrintableSummarySheet";
import { StatusSummaryBar } from "./StatusSummaryBar";
import { UploadHero } from "./UploadHero";
import { prepareAttachmentsForAi } from "@/lib/compressForAi";
import { DEFAULT_OCR_LANG, type OcrLanguageCode } from "@/lib/constants";
import {
  calculateDeadline,
  lockLanguageIndependentFacts,
} from "@/lib/deadline";
import { getPdfVerificationBadge } from "@/lib/exportUtils";
import { HINDI_VALIDATION_ERRORS, UI_COPY, type AppLanguage } from "@/lib/i18n";
import { maskSensitiveData } from "@/lib/masking";
import {
  extractDocumentInBrowser,
  inspectPdfPageCount,
  type BrowserExtractionResult,
  type OcrProgressUpdate,
} from "@/lib/ocr";
import { checkImageQualityFromUrl, type ImageQualityResult } from "@/lib/quality";
import type { NoticeExplanation } from "@/lib/schema";
import {
  formatFileSize,
  validateUploadedFile,
  type FileValidationResult,
} from "@/lib/validateFile";
import { verifyExplanation } from "@/lib/verify";

interface ActiveDocument {
  filename: string;
  bytes: Uint8Array;
  validation: FileValidationResult;
  imageObjectUrl: string | null;
}

function localizedValidationError(
  result: FileValidationResult,
  language: AppLanguage
): string {
  if (language === "Hindi" && result.errorCode && HINDI_VALIDATION_ERRORS[result.errorCode]) {
    return HINDI_VALIDATION_ERRORS[result.errorCode];
  }
  return result.errorMessage ?? "Invalid file.";
}

export function Phase1Workspace() {
  const [language, setLanguage] = useState<AppLanguage>("English");
  const [ocrLang, setOcrLang] = useState<OcrLanguageCode>(DEFAULT_OCR_LANG);
  const copy = UI_COPY[language];

  const [activeDoc, setActiveDoc] = useState<ActiveDocument | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [busyValidating, setBusyValidating] = useState(false);

  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] = useState<OcrProgressUpdate | null>(null);
  const [extraction, setExtraction] = useState<BrowserExtractionResult | null>(null);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [quality, setQuality] = useState<ImageQualityResult | null>(null);

  const [consentAccepted, setConsentAccepted] = useState(false);
  const [isExplaining, setIsExplaining] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMetaByLang, setAiMetaByLang] = useState<
    Partial<Record<AppLanguage, { model: string; durationMs: number; payloadInfo: string }>>
  >({});
  const [explanationsByLang, setExplanationsByLang] = useState<
    Partial<Record<AppLanguage, NoticeExplanation>>
  >({});
  const [deadlineConfirmed, setDeadlineConfirmed] = useState(false);

  useEffect(() => {
    return () => {
      if (activeDoc?.imageObjectUrl) {
        URL.revokeObjectURL(activeDoc.imageObjectUrl);
      }
    };
  }, [activeDoc]);

  const handleStartOver = () => {
    if (activeDoc?.imageObjectUrl) {
      URL.revokeObjectURL(activeDoc.imageObjectUrl);
    }
    setActiveDoc(null);
    setValidationError(null);
    setIsExtracting(false);
    setProgress(null);
    setExtraction(null);
    setExtractionError(null);
    setQuality(null);
    setConsentAccepted(false);
    setIsExplaining(false);
    setAiError(null);
    setAiMetaByLang({});
    setExplanationsByLang({});
    setDeadlineConfirmed(false);
  };

  const processFile = async (file: File) => {
    setBusyValidating(true);
    setValidationError(null);

    try {
      const validation = await validateUploadedFile(file, inspectPdfPageCount);
      if (!validation.isValid || !validation.fileType) {
        setValidationError(localizedValidationError(validation, language));
        setBusyValidating(false);
        return;
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      const imageObjectUrl =
        validation.fileType === "image"
          ? URL.createObjectURL(
              new Blob([bytes.slice().buffer], { type: validation.mimeType ?? undefined })
            )
          : null;

      if (activeDoc?.imageObjectUrl) {
        URL.revokeObjectURL(activeDoc.imageObjectUrl);
      }

      setActiveDoc({
        filename: file.name,
        bytes,
        validation,
        imageObjectUrl,
      });
      setExtraction(null);
      setExtractionError(null);
      setQuality(null);
      setProgress(null);
      setConsentAccepted(false);
      setAiError(null);
      setAiMetaByLang({});
      setExplanationsByLang({});
      setDeadlineConfirmed(false);
      setBusyValidating(false);
      setIsExtracting(true);

      if (validation.fileType === "image" && imageObjectUrl) {
        try {
          const qualityRes = await checkImageQualityFromUrl(imageObjectUrl);
          setQuality(qualityRes);
        } catch {
          setQuality(null);
        }
      }

      try {
        const result = await extractDocumentInBrowser(validation.fileType, bytes, {
          imagePreviewUrl: imageObjectUrl ?? undefined,
          ocrLang,
          onProgress: (update) => setProgress(update),
        });
        setExtraction(result);
      } catch (err) {
        setExtractionError(err instanceof Error ? err.message : "OCR failed");
      } finally {
        setIsExtracting(false);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Could not process file.");
      setBusyValidating(false);
      setIsExtracting(false);
    }
  };

  const handleChangeOcrLang = async (nextLang: OcrLanguageCode) => {
    setOcrLang(nextLang);
    if (!activeDoc?.validation.fileType) return;
    setIsExtracting(true);
    setExtractionError(null);
    setProgress(null);
    try {
      const result = await extractDocumentInBrowser(
        activeDoc.validation.fileType,
        activeDoc.bytes,
        {
          imagePreviewUrl: activeDoc.imageObjectUrl ?? undefined,
          ocrLang: nextLang,
          onProgress: (update) => setProgress(update),
        }
      );
      setExtraction(result);
    } catch (err) {
      setExtractionError(err instanceof Error ? err.message : "OCR failed");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSelectSample = async (filename: string) => {
    setBusyValidating(true);
    setValidationError(null);
    try {
      const response = await fetch(`/samples/${encodeURIComponent(filename)}`);
      if (!response.ok) {
        throw new Error(`Could not load sample file (${response.status})`);
      }
      const blob = await response.blob();
      const sampleFile = new File([blob], filename, { type: "application/pdf" });
      await processFile(sampleFile);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Could not load sample.");
      setBusyValidating(false);
    }
  };

  const handleExplainWithAi = async () => {
    if (!activeDoc?.validation.fileType || !consentAccepted) return;
    setIsExplaining(true);
    setAiError(null);

    try {
      const prepared = await prepareAttachmentsForAi(
        activeDoc.validation.fileType,
        activeDoc.bytes,
        {
          mimeType: activeDoc.validation.mimeType,
          imageUrl: activeDoc.imageObjectUrl,
          pdfPagePreviewUrls: extraction?.pagePreviewUrls ?? [],
        }
      );

      const response = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consentAccepted: true,
          language,
          attachments: prepared.attachments,
        }),
      });

      const data = (await response.json()) as {
        explanation?: NoticeExplanation;
        model?: string;
        durationMs?: number;
        errorCode?: string;
        error?: string;
      };

      if (!response.ok || !data.explanation) {
        if (response.status === 429 || data.errorCode === "rate_limit") {
          throw new Error(copy.rateLimitError);
        }
        if (response.status === 504 || data.errorCode === "timeout") {
          throw new Error(copy.timeoutError);
        }
        throw new Error(data.error || `AI request failed (${response.status})`);
      }

      setExplanationsByLang((prev) => {
        const baseline = prev.English ?? prev.Hindi ?? null;
        const locked = lockLanguageIndependentFacts(baseline, data.explanation!);
        return {
          ...prev,
          [language]: locked,
        };
      });

      const sizeText = formatFileSize(prepared.encodedBytes);
      const payloadSummary = copy.payloadTag.replace("{size}", sizeText) +
        (prepared.wasCompressed ? ` (${copy.compressedTag})` : "");

      setAiMetaByLang((prev) => ({
        ...prev,
        [language]: {
          model: data.model ?? "gemini",
          durationMs: data.durationMs ?? 0,
          payloadInfo: payloadSummary,
        },
      }));
    } catch (err) {
      if (err instanceof TypeError) {
        setAiError(copy.networkOfflineError);
      } else {
        setAiError(err instanceof Error ? err.message : "Failed to explain notice.");
      }
    } finally {
      setIsExplaining(false);
    }
  };

  const maskResult = maskSensitiveData(extraction?.text ?? "");
  const activeExplanation = explanationsByLang[language] ?? null;
  const activeMeta = aiMetaByLang[language] ?? null;
  const otherLang: AppLanguage = language === "English" ? "Hindi" : "English";
  const hasOtherLanguageExplanation = Boolean(explanationsByLang[otherLang]);

  const verificationReport = activeExplanation
    ? verifyExplanation(activeExplanation, extraction?.text ?? "")
    : null;
  const calculatedDeadline = activeExplanation
    ? calculateDeadline(activeExplanation)
    : null;
  const pdfBadge =
    verificationReport && calculatedDeadline
      ? getPdfVerificationBadge(
          verificationReport,
          calculatedDeadline,
          deadlineConfirmed,
          copy
        )
      : null;

  const previewUrls =
    extraction?.pagePreviewUrls && extraction.pagePreviewUrls.length > 0
      ? extraction.pagePreviewUrls
      : activeDoc?.imageObjectUrl
        ? [activeDoc.imageObjectUrl]
        : [];

  return (
    <>
      <div className="flex min-h-screen flex-col bg-[#121214] text-zinc-100 print:hidden">
        <Header
          language={language}
          onLanguageChange={setLanguage}
          copy={copy}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-5 sm:px-6 sm:py-6">
          {!activeDoc ? (
            <UploadHero
              copy={copy}
              errorMessage={validationError}
              busy={busyValidating}
              onSelectFile={processFile}
              onSelectSample={handleSelectSample}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleStartOver}
                  className="min-h-[36px] rounded-lg border border-zinc-800 bg-[#18181b] px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-900"
                >
                  ← {copy.startOver}
                </button>
              </div>

              <StatusSummaryBar
                explanation={activeExplanation}
                report={verificationReport}
                deadline={calculatedDeadline}
                copy={copy}
              />

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6">
                <div className="lg:col-span-4">
                  <DocumentPreview
                    filename={activeDoc.filename}
                    validation={activeDoc.validation}
                    previewUrls={previewUrls}
                    quality={quality}
                    consentAccepted={consentAccepted}
                    onConsentChange={setConsentAccepted}
                    canExplain={!busyValidating}
                    isExplaining={isExplaining}
                    hasExplanation={activeExplanation !== null}
                    onExplainClick={handleExplainWithAi}
                    copy={copy}
                  />
                </div>
                <div className="space-y-4 lg:col-span-8">
                  <AnalysisPanel
                    explanation={activeExplanation}
                    hasOtherLanguageExplanation={hasOtherLanguageExplanation}
                    report={verificationReport}
                    deadline={calculatedDeadline}
                    model={activeMeta?.model ?? null}
                    durationMs={activeMeta?.durationMs ?? null}
                    payloadInfo={activeMeta?.payloadInfo ?? null}
                    isExplaining={isExplaining}
                    consentAccepted={consentAccepted}
                    errorMessage={aiError}
                    onExplainInCurrentLanguage={handleExplainWithAi}
                    copy={copy}
                  />
                  {activeExplanation && verificationReport && calculatedDeadline && (
                    <ExportToolbar
                      key={`${activeDoc.filename}-${language}-${calculatedDeadline.deadlineIso ?? "none"}`}
                      explanation={activeExplanation}
                      report={verificationReport}
                      deadline={calculatedDeadline}
                      confirmed={deadlineConfirmed}
                      onConfirmedChange={setDeadlineConfirmed}
                      language={language}
                      copy={copy}
                    />
                  )}
                  <ExtractedTextBox
                    isExtracting={isExtracting}
                    progress={progress}
                    extraction={extraction}
                    extractionError={extractionError}
                    maskResult={maskResult}
                    ocrLang={ocrLang}
                    onChangeOcrLang={handleChangeOcrLang}
                    copy={copy}
                  />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {activeExplanation &&
        activeExplanation.is_supported_document &&
        calculatedDeadline &&
        pdfBadge && (
          <PrintableSummarySheet
            explanation={activeExplanation}
            deadline={calculatedDeadline}
            verificationLabel={pdfBadge.label}
            isVerified={pdfBadge.verified}
            copy={copy}
          />
        )}
    </>
  );
}
