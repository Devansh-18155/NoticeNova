import { NextRequest, NextResponse } from "next/server";
import { MAX_AI_REQUEST_BYTES } from "@/lib/compressForAi";
import {
  explainDocumentWithGemini,
  LLMError,
  type ExplainDocumentOptions,
} from "@/lib/llm";
import { checkExplainRateLimit, isAllowedOrigin } from "@/lib/rateLimit";
import { ExplainRequestSchema } from "@/lib/schema";

function logEvent(
  level: "info" | "error",
  payload: Record<string, string | number | boolean>
): void {
  // Privacy guarantee: log only operational telemetry (never document bytes, OCR text, summaries, or API keys).
  const serialized = JSON.stringify(payload);
  if (level === "error") {
    console.error(serialized);
  } else {
    console.info(serialized);
  }
}

export async function handleExplainRequest(
  request: NextRequest,
  deps?: {
    explainFn?: (opts: ExplainDocumentOptions) => ReturnType<typeof explainDocumentWithGemini>;
    skipRateLimit?: boolean;
  }
) {
  const startedAt = performance.now();

  try {
    if (!isAllowedOrigin(request.headers)) {
      logEvent("error", {
        event: "explain_error",
        errorCode: "forbidden_origin",
        statusCode: 403,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return NextResponse.json(
        {
          errorCode: "forbidden_origin",
          error: "Cross-origin requests are not allowed.",
        },
        { status: 403 }
      );
    }

    if (!deps?.skipRateLimit) {
      const limit = checkExplainRateLimit(request.headers);
      if (!limit.allowed) {
        logEvent("error", {
          event: "explain_error",
          errorCode: "rate_limit",
          statusCode: 429,
          durationMs: Math.round(performance.now() - startedAt),
        });
        return NextResponse.json(
          {
            errorCode: "rate_limit",
            error: `Too many requests from this IP. Please retry in ${limit.retryAfterSeconds} seconds.`,
          },
          {
            status: 429,
            headers: { "Retry-After": String(limit.retryAfterSeconds) },
          }
        );
      }
    }

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_AI_REQUEST_BYTES) {
        logEvent("error", {
          event: "explain_error",
          errorCode: "payload_too_large",
          statusCode: 413,
          durationMs: Math.round(performance.now() - startedAt),
        });
        return NextResponse.json(
          {
            errorCode: "payload_too_large",
            error:
              "Request exceeds 4 MB limit. Please upload a smaller image or compress before sending.",
          },
          { status: 413 }
        );
      }
    }

    const rawBodyText = await request.text();
    if (Buffer.byteLength(rawBodyText, "utf8") > MAX_AI_REQUEST_BYTES) {
      logEvent("error", {
        event: "explain_error",
        errorCode: "payload_too_large",
        statusCode: 413,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return NextResponse.json(
        {
          errorCode: "payload_too_large",
          error:
            "Request exceeds 4 MB limit. Please upload a smaller image or compress before sending.",
        },
        { status: 413 }
      );
    }

    let jsonBody: unknown;
    try {
      jsonBody = JSON.parse(rawBodyText);
    } catch {
      return NextResponse.json(
        { errorCode: "invalid_json", error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = ExplainRequestSchema.safeParse(jsonBody);
    if (!parsed.success) {
      const consentIssue = parsed.error.issues.some((i) =>
        i.path.includes("consentAccepted")
      );
      const errorCode = consentIssue ? "consent_required" : "invalid_request";
      const message = consentIssue
        ? "Explicit consent is required before sending the unmasked file or image to Gemini AI."
        : "Invalid request payload. Ensure consent is accepted, language is English/Hindi, and 1-3 valid attachments are provided.";

      logEvent("error", {
        event: "explain_error",
        errorCode,
        statusCode: 400,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return NextResponse.json({ errorCode, error: message }, { status: 400 });
    }

    const { language, attachments } = parsed.data;
    const runExplain = deps?.explainFn ?? explainDocumentWithGemini;
    const result = await runExplain({
      attachments,
      language,
    });

    logEvent("info", {
      event: "explain_success",
      language,
      model: result.model,
      attachmentCount: attachments.length,
      durationMs: result.durationMs,
    });

    return NextResponse.json(
      {
        explanation: result.explanation,
        model: result.model,
        durationMs: result.durationMs,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof LLMError) {
      logEvent("error", {
        event: "explain_error",
        errorCode: err.code,
        statusCode: err.statusCode,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return NextResponse.json(
        { errorCode: err.code, error: err.message },
        { status: err.statusCode }
      );
    }

    logEvent("error", {
      event: "explain_error",
      errorCode: "unexpected_error",
      statusCode: 500,
      durationMs: Math.round(performance.now() - startedAt),
    });
    return NextResponse.json(
      {
        errorCode: "unexpected_error",
        error: "Unexpected server error while explaining notice.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleExplainRequest(request);
}
