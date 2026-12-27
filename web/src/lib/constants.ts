export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PDF_PAGES = 3;
export const MIN_DIGITAL_CHARS_PER_PAGE = 30;
export type OcrLanguageCode = "eng" | "eng+hin";
export const DEFAULT_OCR_LANG: OcrLanguageCode = "eng+hin";
export const PDF_OCR_RENDER_SCALE = 2.5;

// OCR preprocessing targets (HTML5 Canvas upscale + grayscale before tesseract.js)
export const OCR_UPSCALE_FACTOR = 2;
export const OCR_MIN_WIDTH_PX = 1600;
export const OCR_MAX_DIM_PX = 2800;

// Recalibrated thresholds for HTML5 Canvas luminance & 4-neighbor Laplacian sharpness
// Computed on a downsampled buffer (max dimension 640px).
export const QUALITY_SAMPLE_MAX_DIM = 640;
export const CANVAS_DARK_BRIGHTNESS_THRESHOLD = 60;
export const CANVAS_BLUR_VARIANCE_THRESHOLD = 85;
export const QUALITY_MIN_PIXELS = 64;

export const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "pdf"]);
export const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);
