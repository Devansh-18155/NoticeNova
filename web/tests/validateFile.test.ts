import { describe, expect, it } from "vitest";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import {
  formatFileSize,
  validateFileHeaderAndSize,
  validatePdfPageCount,
  validateUploadedFile,
} from "@/lib/validateFile";

const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PDF_HEADER = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj");

describe("validateFileHeaderAndSize", () => {
  it("rejects empty files", () => {
    const res = validateFileHeaderAndSize("notice.pdf", new Uint8Array());
    expect(res.isValid).toBe(false);
    expect(res.errorCode).toBe("empty_file");
  });

  it("rejects unsupported extensions", () => {
    const res = validateFileHeaderAndSize("notice.docx", new Uint8Array([1, 2, 3, 4]));
    expect(res.isValid).toBe(false);
    expect(res.errorCode).toBe("unsupported_type");
  });

  it("rejects files over 5 MB", () => {
    const tooBig = new Uint8Array(MAX_FILE_SIZE_BYTES + 1);
    tooBig.set(PDF_HEADER, 0);
    const res = validateFileHeaderAndSize("big.pdf", tooBig);
    expect(res.isValid).toBe(false);
    expect(res.errorCode).toBe("file_too_large");
  });

  it("rejects spoofed PDF and PNG headers", () => {
    const fakePdf = validateFileHeaderAndSize("fake.pdf", new TextEncoder().encode("Hello world"));
    expect(fakePdf.isValid).toBe(false);
    expect(fakePdf.errorCode).toBe("pdf_wrong_format");

    const fakePng = validateFileHeaderAndSize("fake.png", new TextEncoder().encode("NOTPNG"));
    expect(fakePng.isValid).toBe(false);
    expect(fakePng.errorCode).toBe("image_wrong_format");
  });

  it("accepts valid PNG, JPG, and PDF headers within 5 MB", () => {
    const png = validateFileHeaderAndSize("bill.png", PNG_HEADER);
    expect(png.isValid).toBe(true);
    expect(png.fileType).toBe("image");
    expect(png.mimeType).toBe("image/png");

    const jpg = validateFileHeaderAndSize("scan.JPG", JPG_HEADER);
    expect(jpg.isValid).toBe(true);
    expect(jpg.fileType).toBe("image");
    expect(jpg.mimeType).toBe("image/jpeg");

    const pdf = validateFileHeaderAndSize("notice.pdf", PDF_HEADER);
    expect(pdf.isValid).toBe(true);
    expect(pdf.fileType).toBe("pdf");
  });
});

describe("validatePdfPageCount & validateUploadedFile", () => {
  it("enforces max 3 pages on PDFs", () => {
    expect(validatePdfPageCount(0, 1024).errorCode).toBe("pdf_empty");
    expect(validatePdfPageCount(3, 1024).isValid).toBe(true);
    const fourPages = validatePdfPageCount(4, 1024);
    expect(fourPages.isValid).toBe(false);
    expect(fourPages.errorCode).toBe("pdf_too_many_pages");
  });

  it("detects password-protected and corrupted PDFs", async () => {
    const file = new File([PDF_HEADER], "locked.pdf", { type: "application/pdf" });

    const encryptedRes = await validateUploadedFile(file, async () => {
      const err = new Error("No password given");
      err.name = "PasswordException";
      throw err;
    });
    expect(encryptedRes.isValid).toBe(false);
    expect(encryptedRes.errorCode).toBe("pdf_encrypted");

    const corruptRes = await validateUploadedFile(file, async () => {
      throw new Error("Invalid PDF structure");
    });
    expect(corruptRes.isValid).toBe(false);
    expect(corruptRes.errorCode).toBe("pdf_corrupted");
  });

  it("formats file sizes cleanly", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2.00 MB");
  });
});
