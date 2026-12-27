import {
  CANVAS_BLUR_VARIANCE_THRESHOLD,
  CANVAS_DARK_BRIGHTNESS_THRESHOLD,
  QUALITY_MIN_PIXELS,
  QUALITY_SAMPLE_MAX_DIM,
} from "./constants";

export interface ImageQualityResult {
  isOk: boolean;
  isTooDark: boolean;
  isBlurry: boolean;
  brightness: number;
  sharpnessScore: number;
}

/**
 * Compute mean brightness and 4-neighbor discrete Laplacian variance on an RGBA buffer.
 * Works both in headless unit tests (Uint8ClampedArray) and in browser Canvas ImageData.
 */
export function analyzeRgbaImageQuality(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): ImageQualityResult {
  if (width < 3 || height < 3 || width * height < QUALITY_MIN_PIXELS || rgba.length < width * height * 4) {
    return {
      isOk: true,
      isTooDark: false,
      isBlurry: false,
      brightness: 255,
      sharpnessScore: CANVAS_BLUR_VARIANCE_THRESHOLD,
    };
  }

  const pixelCount = width * height;
  const luminance = new Float32Array(pixelCount);
  let sumLuma = 0;

  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4;
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    luminance[i] = luma;
    sumLuma += luma;
  }

  const brightness = sumLuma / pixelCount;

  // 4-neighbor discrete Laplacian over interior pixels
  let countLap = 0;
  let sumLap = 0;
  let sumLapSq = 0;

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const lap =
        luminance[idx - width] +
        luminance[idx + width] +
        luminance[idx - 1] +
        luminance[idx + 1] -
        4 * luminance[idx];
      countLap++;
      sumLap += lap;
      sumLapSq += lap * lap;
    }
  }

  const meanLap = countLap > 0 ? sumLap / countLap : 0;
  const sharpnessScore = countLap > 0 ? Math.max(0, sumLapSq / countLap - meanLap * meanLap) : 0;

  const isTooDark = brightness < CANVAS_DARK_BRIGHTNESS_THRESHOLD;
  const isBlurry = sharpnessScore < CANVAS_BLUR_VARIANCE_THRESHOLD;

  return {
    isOk: !isTooDark && !isBlurry,
    isTooDark,
    isBlurry,
    brightness: Number(brightness.toFixed(1)),
    sharpnessScore: Number(sharpnessScore.toFixed(1)),
  };
}

/**
 * Downsample an HTMLImageElement onto an offscreen HTML5 Canvas and check darkness/blur.
 */
export async function checkImageQualityFromUrl(objectUrl: string): Promise<ImageQualityResult> {
  if (typeof document === "undefined") {
    return {
      isOk: true,
      isTooDark: false,
      isBlurry: false,
      brightness: 255,
      sharpnessScore: CANVAS_BLUR_VARIANCE_THRESHOLD,
    };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not load image for quality check."));
    el.src = objectUrl;
  });

  const maxSide = Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
  const scale = maxSide > QUALITY_SAMPLE_MAX_DIM ? QUALITY_SAMPLE_MAX_DIM / maxSide : 1;
  const width = Math.max(3, Math.round((img.naturalWidth || 1) * scale));
  const height = Math.max(3, Math.round((img.naturalHeight || 1) * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return {
      isOk: true,
      isTooDark: false,
      isBlurry: false,
      brightness: 255,
      sharpnessScore: CANVAS_BLUR_VARIANCE_THRESHOLD,
    };
  }

  ctx.drawImage(img, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  return analyzeRgbaImageQuality(imageData.data, width, height);
}
