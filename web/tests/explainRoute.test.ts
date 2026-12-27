import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { handleExplainRequest } from "@/app/api/explain/route";
import { LLMError } from "@/lib/llm";
import {
  isAllowedOrigin,
  SlidingWindowRateLimiter,
} from "@/lib/rateLimit";

function makeRequest(
  body: unknown,
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest("http://localhost:3000/api/explain", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("/api/explain route error handling & protections", () => {
  it("blocks cross-origin requests cleanly with 403", async () => {
    const req = makeRequest(
      { consentAccepted: true, language: "English", attachments: [] },
      { origin: "https://evil-site.example", host: "noticesaathi.vercel.app" }
    );
    expect(isAllowedOrigin(req.headers)).toBe(false);
    const res = await handleExplainRequest(req, { skipRateLimit: true });
    expect(res.status).toBe(403);
  });

  it("rejects payloads over 4 MB with 413", async () => {
    const hugeBase64 = "A".repeat(4 * 1024 * 1024 + 64);
    const req = makeRequest({
      consentAccepted: true,
      language: "English",
      attachments: [{ mimeType: "image/jpeg", dataBase64: hugeBase64 }],
    });
    const res = await handleExplainRequest(req, { skipRateLimit: true });
    expect(res.status).toBe(413);
    const json = await res.json();
    expect(json.errorCode).toBe("payload_too_large");
  });

  it("rejects more than 3 attachments (max 3 pages) with 400", async () => {
    const att = { mimeType: "image/jpeg", dataBase64: "/9j/4AAQ" };
    const req = makeRequest({
      consentAccepted: true,
      language: "English",
      attachments: [att, att, att, att],
    });
    const res = await handleExplainRequest(req, { skipRateLimit: true });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.errorCode).toBe("invalid_request");
  });

  it("returns 504 on AI timeout and 429 on AI rate limit without logging document text", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const secretText = "PRIVATE_SENSITIVE_MARKER_1234";
      const req = makeRequest({
        consentAccepted: true,
        language: "English",
        attachments: [
          {
            mimeType: "image/jpeg",
            dataBase64: Buffer.from(secretText).toString("base64"),
          },
        ],
      });

      const timeoutRes = await handleExplainRequest(req, {
        skipRateLimit: true,
        explainFn: async () => {
          throw new LLMError("timeout", "AI service timed out", 504);
        },
      });
      expect(timeoutRes.status).toBe(504);

      const req2 = makeRequest({
        consentAccepted: true,
        language: "English",
        attachments: [{ mimeType: "image/jpeg", dataBase64: "/9j/4AAQ" }],
      });
      const rateRes = await handleExplainRequest(req2, {
        skipRateLimit: true,
        explainFn: async () => {
          throw new LLMError("rate_limit", "Quota exceeded", 429);
        },
      });
      expect(rateRes.status).toBe(429);

      const logged = errSpy.mock.calls.flat().join(" ");
      expect(logged).not.toContain(secretText);
      expect(logged).not.toContain("PRIVATE_SENSITIVE");
    } finally {
      errSpy.mockRestore();
    }
  });

  it("enforces sliding-window per-IP rate limiting", () => {
    const limiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 2 });
    const t0 = 1_700_000_000_000;
    expect(limiter.check("1.2.3.4", t0).allowed).toBe(true);
    expect(limiter.check("1.2.3.4", t0 + 1000).allowed).toBe(true);
    const blocked = limiter.check("1.2.3.4", t0 + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // Different IP stays allowed; same IP recovers after window elapses
    expect(limiter.check("5.6.7.8", t0 + 2000).allowed).toBe(true);
    expect(limiter.check("1.2.3.4", t0 + 61_000).allowed).toBe(true);
  });
});
