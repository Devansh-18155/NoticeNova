export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export const DEFAULT_BURST_LIMIT: RateLimitConfig = {
  windowMs: 60_000, // 1 minute
  maxRequests: 10,
};

export const DEFAULT_HOURLY_LIMIT: RateLimitConfig = {
  windowMs: 60 * 60_000, // 1 hour
  maxRequests: 30,
};

/**
 * Best-effort sliding-window in-memory rate limiter for a single Node.js instance.
 * Note: On serverless platforms (like Vercel), cold starts or multiple instances do not share memory;
 * pair with Google AI Studio billing quotas or Upstash Redis for hard global limits.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;

  constructor(config: RateLimitConfig) {
    this.windowMs = config.windowMs;
    this.maxRequests = config.maxRequests;
  }

  check(key: string, nowMs: number = Date.now()): RateLimitDecision {
    const cutoff = nowMs - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const recent = prev.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0];
      const retryMs = Math.max(1000, oldest + this.windowMs - nowMs);
      this.buckets.set(key, recent);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryMs / 1000),
      };
    }

    recent.push(nowMs);
    this.buckets.set(key, recent);
    // Keep map bounded if many distinct IPs appear in one warm instance
    if (this.buckets.size > 2000) {
      const firstKey = this.buckets.keys().next().value;
      if (firstKey !== undefined) {
        this.buckets.delete(firstKey);
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
    };
  }
}

const burstLimiter = new SlidingWindowRateLimiter(DEFAULT_BURST_LIMIT);
const hourlyLimiter = new SlidingWindowRateLimiter(DEFAULT_HOURLY_LIMIT);

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local-client";
}

export function isAllowedOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (!origin) return true; // Non-browser / direct server-side or CLI call
  const host = headers.get("x-forwarded-host") || headers.get("host");
  if (!host) return true;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host;
  } catch {
    return false;
  }
}

export function checkExplainRateLimit(
  headers: Headers,
  nowMs: number = Date.now()
): RateLimitDecision {
  const ip = extractClientIp(headers);
  const burst = burstLimiter.check(ip, nowMs);
  if (!burst.allowed) return burst;
  return hourlyLimiter.check(ip, nowMs);
}
