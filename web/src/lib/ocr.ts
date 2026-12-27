import {
  DEFAULT_OCR_LANG,
  MAX_PDF_PAGES,
  PDF_OCR_RENDER_SCALE,
  type OcrLanguageCode,
} from "./constants";
import { assessDigitalPdfText, joinPdfTextItems, type PdfTextItemLike } from "./pdfTextCheck";
import { preprocessImageForOcr } from "./preprocessOcr";
import type { SupportedFileKind } from "./validateFile";

export type ExtractionMethod = "pypdf_js" | "ocr_image" | "ocr_pdf" | "mixed_pdf";

export interface OcrProgressUpdate {
  stage: string;
  progress: number; // 0..1
  currentPage: number;
  totalPages: number;
}

export interface BrowserExtractionResult {
  text: string;
  pageTexts: string[];
  method: ExtractionMethod;
  ocrLangUsed: OcrLanguageCode | null;
  pagePreviewUrls: string[];
  fallbackOcrPages: number[];
  durationMs: number;
  preprocessInfo: string | null;
  warnings: string[];
}

interface PdfJsPage {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
    canvas: HTMLCanvasElement;
  }) => { promise: Promise<void> };
  getTextContent: () => Promise<{ items: PdfTextItemLike[] }>;
}

interface PdfJsDoc {
  numPages: number;
  getPage: (pageNum: number) => Promise<PdfJsPage>;
  destroy?: () => Promise<void>;
}

async function loadPdfJs() {
  const pdfjsLib = await import("pdfjs-dist");
  if (typeof window !== "undefined" && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  return pdfjsLib;
}

/**
 * Inspect a PDF's page count without mutating the caller's Uint8Array.
 */
export async function inspectPdfPageCount(bytes: Uint8Array): Promise<number> {
  const pdfjsLib = await loadPdfJs();
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  const doc = (await loadingTask.promise) as unknown as PdfJsDoc;
  const pages = doc.numPages;
  if (typeof doc.destroy === "function") {
    await doc.destroy();
  }
  return pages;
}

async function renderPdfPageToPngDataUrl(page: PdfJsPage): Promise<string> {
  const viewport = page.getViewport({ scale: PDF_OCR_RENDER_SCALE });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable for PDF rendering.");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  return canvas.toDataURL("image/png");
}

async function runTesseractWorker(
  imageSources: string[],
  lang: OcrLanguageCode,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<string[]> {
  if (imageSources.length === 0) return [];

  const { createWorker } = await import("tesseract.js");
  let activePage = 1;
  const totalPages = imageSources.length;

  const worker = await createWorker(lang, undefined, {
    logger: (msg: { status?: string; progress?: number }) => {
      if (onProgress) {
        onProgress({
          stage: msg.status || "recognizing text",
          progress: typeof msg.progress === "number" ? msg.progress : 0,
          currentPage: activePage,
          totalPages,
        });
      }
    },
  });

  const results: string[] = [];
  try {
    for (let i = 0; i < imageSources.length; i++) {
      activePage = i + 1;
      const output = await worker.recognize(imageSources[i]);
      results.push((output?.data?.text ?? "").trim());
    }
  } finally {
    await worker.terminate();
  }
  return results;
}

/**
 * Extract text from a validated JPG, PNG, or PDF completely inside the browser.
 * - Images are upscaled and converted to grayscale before Tesseract.js OCR.
 * - PDFs extract digital text via pdf.js and fall back to upscaled+grayscale OCR
 *   whenever any page has empty or garbled text.
 */
export async function extractDocumentInBrowser(
  fileKind: SupportedFileKind,
  bytes: Uint8Array,
  options?: {
    imagePreviewUrl?: string;
    ocrLang?: OcrLanguageCode;
    onProgress?: (update: OcrProgressUpdate) => void;
  }
): Promise<BrowserExtractionResult> {
  const startedAt = performance.now();
  const ocrLang: OcrLanguageCode = options?.ocrLang ?? DEFAULT_OCR_LANG;
  const onProgress = options?.onProgress;

  if (fileKind === "image") {
    const src =
      options?.imagePreviewUrl ||
      URL.createObjectURL(new Blob([bytes.slice().buffer]));
    const shouldRevoke = !options?.imagePreviewUrl;
    try {
      onProgress?.({
        stage: "Upscaling & grayscaling image",
        progress: 0.1,
        currentPage: 1,
        totalPages: 1,
      });
      const pre = await preprocessImageForOcr(src);
      const [ocrText] = await runTesseractWorker([pre.dataUrl], ocrLang, onProgress);
      const warnings = ocrText ? [] : ["No readable text was detected in this image."];
      const durationMs = Math.round(performance.now() - startedAt);
      const preprocessInfo = pre.grayscaleApplied
        ? `${pre.originalWidth}x${pre.originalHeight} → ${pre.processedWidth}x${pre.processedHeight} (${pre.scale}x grayscale)`
        : null;

      return {
        text: ocrText,
        pageTexts: [ocrText],
        method: "ocr_image",
        ocrLangUsed: ocrLang,
        pagePreviewUrls: [src],
        fallbackOcrPages: [1],
        durationMs,
        preprocessInfo,
        warnings,
      };
    } finally {
      if (shouldRevoke) {
        URL.revokeObjectURL(src);
      }
    }
  }

  const pdfjsLib = await loadPdfJs();
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  const doc = (await loadingTask.promise) as unknown as PdfJsDoc;

  const pageCount = Math.min(doc.numPages, MAX_PDF_PAGES);
  const pagePreviewUrls: string[] = [];
  const digitalTexts: string[] = [];
  const ocrQueueIndices: number[] = [];
  const warnings: string[] = [];

  try {
    for (let p = 1; p <= pageCount; p++) {
      onProgress?.({
        stage: `Rendering PDF page ${p}`,
        progress: p / Math.max(1, pageCount),
        currentPage: p,
        totalPages: pageCount,
      });

      const page = await doc.getPage(p);
      const previewUrl = await renderPdfPageToPngDataUrl(page);
      pagePreviewUrls.push(previewUrl);

      const content = await page.getTextContent();
      const pageText = joinPdfTextItems(content.items || []);
      const check = assessDigitalPdfText(pageText);

      if (check.usable) {
        digitalTexts.push(pageText);
      } else {
        digitalTexts.push("");
        ocrQueueIndices.push(p - 1);
      }
    }
  } finally {
    if (typeof doc.destroy === "function") {
      await doc.destroy();
    }
  }

  const finalPageTexts = [...digitalTexts];
  const fallbackOcrPages = ocrQueueIndices.map((idx) => idx + 1);
  let preprocessInfo: string | null = null;

  if (ocrQueueIndices.length > 0) {
    const preProcessedUrls: string[] = [];
    for (const idx of ocrQueueIndices) {
      const pre = await preprocessImageForOcr(pagePreviewUrls[idx]);
      preProcessedUrls.push(pre.dataUrl);
      if (!preprocessInfo && pre.grayscaleApplied) {
        preprocessInfo = `${pre.originalWidth}x${pre.originalHeight} → ${pre.processedWidth}x${pre.processedHeight} (${pre.scale}x grayscale)`;
      }
    }
    const ocrResults = await runTesseractWorker(preProcessedUrls, ocrLang, onProgress);
    ocrQueueIndices.forEach((pageIdx, i) => {
      finalPageTexts[pageIdx] = ocrResults[i] ?? "";
    });
    warnings.push(
      `Digital text was missing or garbled on page(s) ${fallbackOcrPages.join(", ")}; ran browser OCR fallback.`
    );
  }

  const combinedText = finalPageTexts
    .map((txt) => txt.trim())
    .filter(Boolean)
    .join("\n\n");

  const method: ExtractionMethod =
    ocrQueueIndices.length === 0
      ? "pypdf_js"
      : ocrQueueIndices.length === pageCount
        ? "ocr_pdf"
        : "mixed_pdf";

  if (!combinedText) {
    warnings.push("No readable text could be extracted from this PDF.");
  }

  const durationMs = Math.round(performance.now() - startedAt);
  return {
    text: combinedText,
    pageTexts: finalPageTexts,
    method,
    ocrLangUsed: ocrQueueIndices.length > 0 ? ocrLang : null,
    pagePreviewUrls,
    fallbackOcrPages,
    durationMs,
    preprocessInfo,
    warnings,
  };
}
