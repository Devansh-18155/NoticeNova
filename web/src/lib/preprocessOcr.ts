import { OCR_MAX_DIM_PX, OCR_MIN_WIDTH_PX, OCR_UPSCALE_FACTOR } from "./constants";

export interface UpscaledSize {
  width: number;
  height: number;
  scale: number;
}

export interface OcrPreprocessResult {
  dataUrl: string;
  originalWidth: number;
  originalHeight: number;
  processedWidth: number;
  processedHeight: number;
  scale: number;
  grayscaleApplied: boolean;
}

/**
 * Calculate target dimensions that upscale small/medium document photos before OCR
 * while capping very large camera images to keep WASM OCR fast and within memory limits.
 */
export function computeUpscaledDimensions(
  width: number,
  height: number
): UpscaledSize {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));

  let desiredScale = OCR_UPSCALE_FACTOR;
  if (safeW * desiredScale < OCR_MIN_WIDTH_PX) {
    desiredScale = OCR_MIN_WIDTH_PX / safeW;
  }

  const maxOriginalSide = Math.max(safeW, safeH);
  const maxAllowedScale = OCR_MAX_DIM_PX / maxOriginalSide;
  const finalScale = Math.max(1, Math.min(desiredScale, maxAllowedScale));

  return {
    width: Math.max(1, Math.round(safeW * finalScale)),
    height: Math.max(1, Math.round(safeH * finalScale)),
    scale: Number(finalScale.toFixed(2)),
  };
}

/**
 * Convert an RGBA pixel buffer in-place or into a new buffer using Rec.601 luminance grayscale.
 * Keeps text strokes sharp while removing colored backgrounds/tint noise before OCR.
 */
export function convertRgbaToGrayscale(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const luma = Math.round(
      0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]
    );
    out[i] = luma;
    out[i + 1] = luma;
    out[i + 2] = luma;
    out[i + 3] = rgba[i + 3];
  }
  return out;
}

/**
 * Browser Canvas preprocessing: upscales the image/rendered PDF canvas and converts it to grayscale PNG.
 */
export async function preprocessImageForOcr(
  imageUrl: string
): Promise<OcrPreprocessResult> {
  if (typeof document === "undefined") {
    return {
      dataUrl: imageUrl,
      originalWidth: 0,
      originalHeight: 0,
      processedWidth: 0,
      processedHeight: 0,
      scale: 1,
      grayscaleApplied: false,
    };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not load image for OCR preprocessing."));
    el.src = imageUrl;
  });

  const origW = Math.max(1, img.naturalWidth || img.width || 1);
  const origH = Math.max(1, img.naturalHeight || img.height || 1);
  const target = computeUpscaledDimensions(origW, origH);

  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return {
      dataUrl: imageUrl,
      originalWidth: origW,
      originalHeight: origH,
      processedWidth: origW,
      processedHeight: origH,
      scale: 1,
      grayscaleApplied: false,
    };
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, target.width, target.height);

  const frame = ctx.getImageData(0, 0, target.width, target.height);
  const gray = convertRgbaToGrayscale(frame.data);
  frame.data.set(gray);
  ctx.putImageData(frame, 0, 0);

  return {
    dataUrl: canvas.toDataURL("image/png"),
    originalWidth: origW,
    originalHeight: origH,
    processedWidth: target.width,
    processedHeight: target.height,
    scale: target.scale,
    grayscaleApplied: true,
  };
}
