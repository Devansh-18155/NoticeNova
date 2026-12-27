import { MIN_DIGITAL_CHARS_PER_PAGE } from "./constants";

export interface PdfTextItemLike {
  str: string;
  transform?: number[];
  hasEOL?: boolean;
}

export interface DigitalTextAssessment {
  usable: boolean;
  reason:
    | null
    | "too_short"
    | "replacement_chars"
    | "control_chars"
    | "pua_glyphs"
    | "garbled_encoding"
    | "garbled_symbols";
}

/**
 * Join pdf.js text items into readable lines using Y-coordinates so columns/rows stay separated.
 */
export function joinPdfTextItems(items: PdfTextItemLike[]): string {
  const lines: string[] = [];
  let currentLine = "";
  let lastY: number | null = null;

  for (const item of items) {
    const raw = item.str ?? "";
    const y = Array.isArray(item.transform) && item.transform.length >= 6 ? item.transform[5] : null;

    if (y !== null && lastY !== null && Math.abs(y - lastY) > 3.5) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = raw;
    } else if (!currentLine) {
      currentLine = raw;
    } else if (raw && !currentLine.endsWith(" ") && !raw.startsWith(" ")) {
      currentLine += ` ${raw}`;
    } else {
      currentLine += raw;
    }

    if (y !== null) {
      lastY = y;
    }
    if (item.hasEOL) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = "";
      lastY = null;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines.join("\n").trim();
}

/**
 * Detect missing, sparse, or garbled PDF text (mojibake, replacement glyphs, PUA, or legacy non-Unicode fonts)
 * so we fall back to Tesseract OCR automatically.
 */
export function assessDigitalPdfText(text: string): DigitalTextAssessment {
  const trimmed = text.trim();
  const nonSpaceChars = trimmed.replace(/\s+/g, "");

  if (nonSpaceChars.length < MIN_DIGITAL_CHARS_PER_PAGE) {
    return { usable: false, reason: "too_short" };
  }

  // 1. Unicode replacement characters (\uFFFD) indicate broken ToUnicode decoding
  const replacementMatches = nonSpaceChars.match(/\uFFFD/g);
  if (replacementMatches && replacementMatches.length >= 2) {
    return { usable: false, reason: "replacement_chars" };
  }

  // 2. Unexpected control characters
  const controlMatches = trimmed.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g);
  if (controlMatches && controlMatches.length >= 2) {
    return { usable: false, reason: "control_chars" };
  }

  // 3. Private Use Area glyphs often appear with custom/legacy embedded fonts
  const puaMatches = nonSpaceChars.match(/[\uE000-\uF8FF]/g);
  if (puaMatches && puaMatches.length >= 2) {
    return { usable: false, reason: "pua_glyphs" };
  }

  // 4. High-byte Latin-1 mojibake (e.g. Ã, Â, ï¿½) not expected in English/Hindi notices
  const latinMojibakeMatches = nonSpaceChars.match(/[\u0080-\u00FF]/g);
  if (
    latinMojibakeMatches &&
    latinMojibakeMatches.length >= 3 &&
    latinMojibakeMatches.length / nonSpaceChars.length >= 0.03
  ) {
    return { usable: false, reason: "garbled_encoding" };
  }

  // 5. Mid/start-word symbols or stray high-byte glyphs typical of non-Unicode legacy Hindi fonts
  // (e.g., KrutiDev: "dk;kZy; eftLVªsV ;g")
  const legacyFontTokens = trimmed.match(
    /;[A-Za-z]|[A-Za-z];[A-Za-z]|[A-Za-z][\u0080-\u00FF]|[\u0080-\u00FF][A-Za-z]|[A-Za-z][~^`|{}[\]][A-Za-z]/g
  );
  if (legacyFontTokens && legacyFontTokens.length >= 2) {
    return { usable: false, reason: "garbled_symbols" };
  }

  // 6. Readable alphanumeric (ASCII + Devanagari) character ratio check
  const readableMatches = nonSpaceChars.match(/[A-Za-z0-9\u0900-\u097F]/g);
  const readableRatio = (readableMatches ? readableMatches.length : 0) / nonSpaceChars.length;
  if (readableRatio < 0.52) {
    return { usable: false, reason: "garbled_symbols" };
  }

  return { usable: true, reason: null };
}
