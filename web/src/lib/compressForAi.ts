import type { ExplainAttachment } from "./schema";
import type { SupportedFileKind } from "./validateFile";

// Keep total request payload comfortably below Vercel's 4.5 MB limit (target < 4 MB).
export const MAX_AI_REQUEST_BYTES = 4 * 1024 * 1024;
export const MAX_AI_RAW_PAYLOAD_BYTES = 2_600_000;
export const AI_MAX_IMAGE_SIDE_PX = 2000;

export interface PreparedAiPayload {
  attachments: ExplainAttachment[];
  originalBytes: number;
  encodedBytes: number;
  wasCompressed: boolean;
}

/**
 * Compute proportional dimensions capped at `maxSide` so oversized phone camera shots shrink cleanly.
 */
export function computeAiResizeDimensions(
  width: number,
  height: number,
  maxSide = AI_MAX_IMAGE_SIDE_PX
): { width: number; height: number; scaled: boolean } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxSide) {
    return { width: safeW, height: safeH, scaled: false };
  }
  const ratio = maxSide / longest;
  return {
    width: Math.max(1, Math.round(safeW * ratio)),
    height: Math.max(1, Math.round(safeH * ratio)),
    scaled: true,
  };
}

/**
 * Chunk-safe Uint8Array -> base64 conversion (avoids call-stack overflow on large buffers).
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(""));
}

async function compressDataUrlToJpegBase64(
  sourceUrl: string,
  maxTargetBytes: number
): Promise<{ dataBase64: string; byteLength: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Failed to load image for compression."));
    el.src = sourceUrl;
  });

  const dims = computeAiResizeDimensions(
    img.naturalWidth || img.width || 1,
    img.naturalHeight || img.height || 1
  );

  const canvas = document.createElement("canvas");
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable while compressing image.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, dims.width, dims.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, dims.width, dims.height);

  const qualities = [0.85, 0.72, 0.6, 0.48, 0.36];
  for (const q of qualities) {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("JPEG compression failed."))),
        "image/jpeg",
        q
      );
    });
    if (blob.size <= maxTargetBytes || q === qualities[qualities.length - 1]) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      return {
        dataBase64: uint8ArrayToBase64(buf),
        byteLength: buf.byteLength,
      };
    }
  }

  throw new Error("Could not compress image under the 4 MB payload limit.");
}

/**
 * Prepare compressed attachments for POST /api/explain so total JSON stays < 4 MB.
 * Keeps AI reading the original/unmasked document separate from local OCR.
 */
export async function prepareAttachmentsForAi(
  fileKind: SupportedFileKind,
  rawBytes: Uint8Array,
  options?: {
    mimeType?: string | null;
    imageUrl?: string | null;
    pdfPagePreviewUrls?: string[];
  }
): Promise<PreparedAiPayload> {
  const originalBytes = rawBytes.byteLength;

  if (fileKind === "pdf") {
    if (originalBytes <= MAX_AI_RAW_PAYLOAD_BYTES) {
      const dataBase64 = uint8ArrayToBase64(rawBytes);
      return {
        attachments: [{ mimeType: "application/pdf", dataBase64 }],
        originalBytes,
        encodedBytes: dataBase64.length,
        wasCompressed: false,
      };
    }

    const pageUrls = options?.pdfPagePreviewUrls ?? [];
    if (pageUrls.length === 0) {
      throw new Error(
        "This PDF exceeds the 4 MB upload payload limit. Please wait for page previews to load and retry."
      );
    }

    const perPageBudget = Math.floor(MAX_AI_RAW_PAYLOAD_BYTES / pageUrls.length);
    const attachments: ExplainAttachment[] = [];
    let totalEncoded = 0;

    for (const url of pageUrls) {
      const compressed = await compressDataUrlToJpegBase64(url, perPageBudget);
      attachments.push({ mimeType: "image/jpeg", dataBase64: compressed.dataBase64 });
      totalEncoded += compressed.dataBase64.length;
    }

    return {
      attachments,
      originalBytes,
      encodedBytes: totalEncoded,
      wasCompressed: true,
    };
  }

  // Image (JPG or PNG): compress via Canvas when needed (or convert heavy PNGs to JPEG)
  const mimeType = options?.mimeType === "image/png" ? "image/png" : "image/jpeg";
  if (originalBytes <= 1_200_000 && mimeType === "image/jpeg") {
    const dataBase64 = uint8ArrayToBase64(rawBytes);
    return {
      attachments: [{ mimeType, dataBase64 }],
      originalBytes,
      encodedBytes: dataBase64.length,
      wasCompressed: false,
    };
  }

  const srcUrl =
    options?.imageUrl || URL.createObjectURL(new Blob([rawBytes.slice().buffer], { type: mimeType }));
  const shouldRevoke = !options?.imageUrl;

  try {
    const compressed = await compressDataUrlToJpegBase64(srcUrl, MAX_AI_RAW_PAYLOAD_BYTES);
    return {
      attachments: [{ mimeType: "image/jpeg", dataBase64: compressed.dataBase64 }],
      originalBytes,
      encodedBytes: compressed.dataBase64.length,
      wasCompressed: true,
    };
  } finally {
    if (shouldRevoke) {
      URL.revokeObjectURL(srcUrl);
    }
  }
}
