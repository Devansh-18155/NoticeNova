import { z } from "zod";

export const NOT_FOUND = "Not found";

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const NullableIsoDateSchema = z
  .string()
  .nullable()
  .transform((val) => {
    if (val === null) return null;
    const trimmed = val.trim();
    if (!trimmed || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "not found") {
      return null;
    }
    return trimmed;
  })
  .refine((val) => val === null || isValidIsoCalendarDate(val), {
    message: "Expected YYYY-MM-DD calendar date or null",
  });

const CleanedTextField = z
  .string()
  .nullable()
  .optional()
  .transform((val) => {
    const trimmed = (val ?? "").trim();
    return trimmed.length > 0 ? trimmed : NOT_FOUND;
  });

export const LanguageIndependentDateSchema = z.object({
  iso_date: NullableIsoDateSchema,
  source_line: CleanedTextField,
});

export const ResponsePeriodSchema = z.object({
  days: z
    .number()
    .int()
    .min(1)
    .max(3650)
    .nullable(),
  source_line: CleanedTextField,
});

export const AdditionalDateEntrySchema = z.object({
  label: CleanedTextField,
  iso_date: NullableIsoDateSchema,
  display_value: CleanedTextField,
  source_line: CleanedTextField,
});

export const AmountEntrySchema = z.object({
  label: CleanedTextField,
  numeric_value: z.number().finite().nonnegative().nullable(),
  currency: z
    .string()
    .nullable()
    .optional()
    .transform((val) => {
      const trimmed = (val ?? "").trim().toUpperCase();
      return trimmed || "INR";
    }),
  display_value: CleanedTextField,
  source_line: CleanedTextField,
});

export const NoticeExplanationSchema = z.object({
  is_supported_document: z.boolean(),
  document_type: CleanedTextField,
  summary: CleanedTextField,
  action_steps: z
    .array(z.string())
    .default([])
    .transform((steps) => steps.map((s) => s.trim()).filter(Boolean)),
  notice_date: LanguageIndependentDateSchema,
  response_period: ResponsePeriodSchema,
  explicit_due_date: LanguageIndependentDateSchema,
  other_dates: z.array(AdditionalDateEntrySchema).default([]),
  amounts: z.array(AmountEntrySchema).default([]),
});

export type NoticeExplanation = z.infer<typeof NoticeExplanationSchema>;
export type LanguageIndependentDate = z.infer<typeof LanguageIndependentDateSchema>;
export type ResponsePeriod = z.infer<typeof ResponsePeriodSchema>;
export type AmountEntry = z.infer<typeof AmountEntrySchema>;
export type AdditionalDateEntry = z.infer<typeof AdditionalDateEntrySchema>;

export const ExplainAttachmentSchema = z.object({
  mimeType: z.enum(["image/jpeg", "image/png", "application/pdf"]),
  dataBase64: z.string().min(1),
});

export const ExplainRequestSchema = z.object({
  consentAccepted: z.literal(true),
  language: z.enum(["English", "Hindi"]),
  attachments: z.array(ExplainAttachmentSchema).min(1).max(3),
});

export type ExplainRequest = z.infer<typeof ExplainRequestSchema>;
export type ExplainAttachment = z.infer<typeof ExplainAttachmentSchema>;

/**
 * Remove optional markdown ```json fences before JSON.parse.
 */
export function stripJsonCodeFence(rawText: string): string {
  const cleaned = rawText.trim();
  const fenced = cleaned.match(/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i);
  if (fenced) {
    return fenced[1].trim();
  }
  return cleaned;
}

/**
 * Parse raw AI text output and validate against the language-independent NoticeExplanation Zod schema.
 */
export function parseExplanationJson(rawText: string): NoticeExplanation {
  const stripped = stripJsonCodeFence(rawText);
  const parsed: unknown = JSON.parse(stripped);
  return NoticeExplanationSchema.parse(parsed);
}
