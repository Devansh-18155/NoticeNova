export type SensitiveDataType = "GSTIN" | "PAN" | "Aadhaar" | "Account Number";

export interface MaskingResult {
  maskedText: string;
  detectedTypes: SensitiveDataType[];
}

const GSTIN_REGEX = /\b\d{2}[A-Za-z]{5}\d{4}[A-Za-z][A-Za-z\d][Zz][A-Za-z\d]\b/g;
const PAN_REGEX = /\b[A-Za-z]{5}\d{4}[A-Za-z]\b/g;
// 12-digit Aadhaar (optionally grouped as 4-4-4 with spaces or hyphens)
const AADHAAR_REGEX = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
// Bank account numbers preceded by an account label (English or Hindi)
const ACCOUNT_REGEX =
  /((?:account\s*(?:no\.?|number|#)?|a\/c\s*(?:no\.?)?|acct\.?\s*(?:no\.?)?|खाता\s*(?:संख्या|सं\.?|नं\.?)|बैंक\s*खाता)\s*[:\-–]?\s*)(\d[\d\s-]{7,18}\d)/gi;

/**
 * Mask Aadhaar, PAN, GSTIN, and bank account numbers in displayed text.
 * Keeps the document readable while hiding identifying digits/letters.
 */
export function maskSensitiveData(text: string): MaskingResult {
  if (!text) {
    return { maskedText: "", detectedTypes: [] };
  }

  const detected = new Set<SensitiveDataType>();
  let masked = text;

  // Mask GSTIN before standalone PAN because GSTIN embeds the 10-char PAN at index 2..12.
  masked = masked.replace(GSTIN_REGEX, (match) => {
    detected.add("GSTIN");
    return `${match.slice(0, 2)}**********${match.slice(12)}`;
  });

  masked = masked.replace(PAN_REGEX, (match) => {
    detected.add("PAN");
    return `XXXXXX${match.slice(-4)}`;
  });

  // Mask context-labeled bank account numbers before standalone 12-digit Aadhaar
  // so 12-digit account numbers are categorized accurately.
  masked = masked.replace(ACCOUNT_REGEX, (_full, prefix: string, numberPart: string) => {
    const digitsOnly = numberPart.replace(/\D/g, "");
    if (digitsOnly.length < 9 || digitsOnly.length > 18) {
      return `${prefix}${numberPart}`;
    }
    detected.add("Account Number");
    return `${prefix}${"X".repeat(Math.max(4, digitsOnly.length - 4))}${digitsOnly.slice(-4)}`;
  });

  masked = masked.replace(AADHAAR_REGEX, (match) => {
    const digitsOnly = match.replace(/\D/g, "");
    if (digitsOnly.length !== 12) {
      return match;
    }
    detected.add("Aadhaar");
    return `XXXX-XXXX-${digitsOnly.slice(-4)}`;
  });

  return {
    maskedText: masked,
    detectedTypes: Array.from(detected),
  };
}
