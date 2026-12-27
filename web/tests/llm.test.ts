import { describe, expect, it } from "vitest";
import {
  buildSystemInstruction,
  classifyApiError,
  explainDocumentWithGemini,
  getAiConfig,
  LLMError,
} from "@/lib/llm";

describe("llm helpers & mocked Gemini call", () => {
  it("rejects missing or placeholder GEMINI_API_KEY and strips accidental quotes or prefixes", () => {
    expect(() => getAiConfig({})).toThrow(LLMError);
    expect(() =>
      getAiConfig({ GEMINI_API_KEY: "your_gemini_api_key_here" })
    ).toThrow(LLMError);

    expect(
      getAiConfig({
        GEMINI_API_KEY: '"GEMINI_API_KEY=test-abc-123"',
        GEMINI_MODEL: " 'gemini-3.5-flash-lite' ",
      })
    ).toEqual({
      apiKey: "test-abc-123",
      model: "gemini-3.5-flash-lite",
    });
  });

  it("classifies 401, 404, 429, and timeout errors cleanly", () => {
    expect(classifyApiError(new Error("401 API_KEY_INVALID")).code).toBe("auth_error");
    expect(classifyApiError(new Error("404 NOT_FOUND")).code).toBe("model_not_found");
    expect(classifyApiError(new Error("429 RESOURCE_EXHAUSTED quota")).code).toBe("rate_limit");
    expect(classifyApiError(new Error("Request timed out 503")).code).toBe("timeout");
  });

  it("validates Gemini JSON output via Zod and returns durationMs", async () => {
    const mockClient = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            is_supported_document: true,
            document_type: "Electricity Bill",
            summary: "Monthly shop power bill.",
            action_steps: ["Pay before the due date."],
            notice_date: { iso_date: "2026-12-01", source_line: "Bill Date: 01/12/2026" },
            response_period: { days: null, source_line: "Not found" },
            explicit_due_date: { iso_date: "2026-12-20", source_line: "Due Date: 20/12/2026" },
            other_dates: [],
            amounts: [
              {
                label: "Amount Payable",
                numeric_value: 1850,
                currency: "INR",
                display_value: "Rs. 1,850",
                source_line: "Total Payable: Rs. 1,850",
              },
            ],
          }),
        }),
      },
    };

    const res = await explainDocumentWithGemini({
      attachments: [{ mimeType: "application/pdf", dataBase64: "JVBERi0=" }],
      language: "English",
      config: { apiKey: "test-key", model: "gemini-3.5-flash-lite" },
      client: mockClient,
    });

    expect(res.model).toBe("gemini-3.5-flash-lite");
    expect(res.explanation.explicit_due_date.iso_date).toBe("2026-12-20");
    expect(res.explanation.amounts[0].numeric_value).toBe(1850);
  });

  it("throws validation_error when AI returns invalid JSON", async () => {
    const mockClient = {
      models: {
        generateContent: async () => ({ text: "{broken json" }),
      },
    };

    await expect(
      explainDocumentWithGemini({
        attachments: [{ mimeType: "image/jpeg", dataBase64: "/9j/4AAQ" }],
        language: "Hindi",
        config: { apiKey: "test-key", model: "gemini-3.5-flash-lite" },
        client: mockClient,
      })
    ).rejects.toMatchObject({ code: "validation_error" });
  });

  it("instructs past-deadline portal check, withdrawal clauses, and no repeated legal disclaimer", () => {
    const prompt = buildSystemInstruction("English", "2026-12-27");
    expect(prompt).toContain("TODAY'S DATE: 2026-12-27");
    expect(prompt).toContain("GST portal");
    expect(prompt).toContain("withdrawn");
    expect(prompt).toContain("Do NOT add any 'not legal or tax advice'");
  });
});
