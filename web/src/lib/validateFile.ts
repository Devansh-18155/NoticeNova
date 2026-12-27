import { ALLOWED_EXTENSIONS, MAX_FILE_SIZE_BYTES, MAX_PDF_PAGES } from "./constants";

export type SupportedFileKind = "image" | "pdf";

export type ValidationErrorCode =
  | "empty_file"
  | "unsupported_type"
  | "file_too_large"
  | "image_wrong_format"
  | "image_corrupted"
  | "pdf_wrong_format"
  | "pdf_encrypted"
  | "pdf_corrupted"
  | "pdf_empty"
  | "pdf_too_many_pages";

export interface FileValidationResult {
  isValid: boolean;
  fileType: SupportedFileKind | null;
  mimeType: string | null;
  sizeBytes: number;
  pageCount: number;
  errorCode: ValidationErrorCode | null;
  errorMessage: string | null;
}

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx + 1).trim().toLowerCase() : "";
}

function startsWithPngSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function startsWithJpegSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function startsWithPdfSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  // Allow leading UTF-8 BOM or whitespace before %PDF-
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    i = 3;
  }
  while (i < bytes.length && i < 64 && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) {
    i++;
  }
  if (i + 5 > bytes.length) return false;
  return (
    bytes[i] === 0x25 && // %
    bytes[i + 1] === 0x50 && // P
    bytes[i + 2] === 0x44 && // D
    bytes[i + 3] === 0x46 && // F
    bytes[i + 4] === 0x2d // -
  );
}

function fail(
  sizeBytes: number,
  errorCode: ValidationErrorCode,
  errorMessage: string
): FileValidationResult {
  return {
    isValid: false,
    fileType: null,
    mimeType: null,
    sizeBytes,
    pageCount: 0,
    errorCode,
    errorMessage,
  };
}

/**
 * Synchronous header/size/extension validation (usable in both browser and unit tests).
 * For PDFs, pass inspected pageCount or call `validateUploadedFile` which inspects via pdfjs-dist.
 */
export function validateFileHeaderAndSize(
  filename: string,
  bytes: Uint8Array
): FileValidationResult {
  const sizeBytes = bytes.byteLength;
  if (sizeBytes === 0) {
    return fail(sizeBytes, "empty_file", "The uploaded file is empty. Please upload a valid JPG, PNG, or PDF.");
  }

  const ext = getExtension(filename);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return fail(sizeBytes, "unsupported_type", "Unsupported file type. Please upload only JPG, PNG, or PDF files.");
  }

  if (sizeBytes > MAX_FILE_SIZE_BYTES) {
    return fail(sizeBytes, "file_too_large", "File size exceeds 5 MB. Please upload a file up to 5 MB.");
  }

  if (ext === "pdf") {
    if (!startsWithPdfSignature(bytes)) {
      return fail(sizeBytes, "pdf_wrong_format", "This file is not a valid PDF document.");
    }
    return {
      isValid: true,
      fileType: "pdf",
      mimeType: "application/pdf",
      sizeBytes,
      pageCount: 1,
      errorCode: null,
      errorMessage: null,
    };
  }

  if (ext === "png") {
    if (!startsWithPngSignature(bytes)) {
      return fail(sizeBytes, "image_wrong_format", "Invalid PNG image header. Please upload a real PNG file.");
    }
    return {
      isValid: true,
      fileType: "image",
      mimeType: "image/png",
      sizeBytes,
      pageCount: 1,
      errorCode: null,
      errorMessage: null,
    };
  }

  // jpg / jpeg
  if (!startsWithJpegSignature(bytes)) {
    return fail(sizeBytes, "image_wrong_format", "Invalid JPG image header. Please upload a real JPG or JPEG file.");
  }
  return {
    isValid: true,
    fileType: "image",
    mimeType: "image/jpeg",
    sizeBytes,
    pageCount: 1,
    errorCode: null,
    errorMessage: null,
  };
}

/**
 * Check PDF page limit against an already-inspected page count.
 */
export function validatePdfPageCount(pageCount: number, sizeBytes: number): FileValidationResult {
  if (pageCount <= 0) {
    return fail(sizeBytes, "pdf_empty", "This PDF has no pages. Please upload a valid document.");
  }
  if (pageCount > MAX_PDF_PAGES) {
    return fail(
      sizeBytes,
      "pdf_too_many_pages",
      `This PDF has ${pageCount} pages. Maximum ${MAX_PDF_PAGES} pages are allowed.`
    );
  }
  return {
    isValid: true,
    fileType: "pdf",
    mimeType: "application/pdf",
    sizeBytes,
    pageCount,
    errorCode: null,
    errorMessage: null,
  };
}

/**
 * Full upload validation (includes inspecting PDF page count & password protection via pdfjs-dist in browser).
 */
export async function validateUploadedFile(
  file: File,
  inspectPdfPages?: (bytes: Uint8Array) => Promise<number>
): Promise<FileValidationResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const headerResult = validateFileHeaderAndSize(file.name, bytes);
  if (!headerResult.isValid || headerResult.fileType !== "pdf") {
    return headerResult;
  }

  if (!inspectPdfPages) {
    return headerResult;
  }

  try {
    const pageCount = await inspectPdfPages(bytes);
    return validatePdfPageCount(pageCount, bytes.byteLength);
  } catch (err) {
    const message = err instanceof Error ? err.message.toLowerCase() : "";
    const name = err instanceof Error ? err.name.toLowerCase() : "";
    if (name.includes("password") || message.includes("password") || message.includes("encrypted")) {
      return fail(
        bytes.byteLength,
        "pdf_encrypted",
        "This PDF is password-protected. Please upload an unlocked PDF."
      );
    }
    return fail(
      bytes.byteLength,
      "pdf_corrupted",
      "Could not read this PDF. Please check that the file is not corrupted."
    );
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
