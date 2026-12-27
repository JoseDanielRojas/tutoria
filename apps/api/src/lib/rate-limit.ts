import type { Context, MiddlewareHandler } from 'hono';
import { AppError } from './errors.ts';
import type { AppEnv } from './hono-env.ts';

/**
 * Per-key rate limiting [BE-X-07]. Storage-agnostic: the API uses the Postgres limiter shared by
 * every machine (`modules/limits/privileged/pg-limits.ts`, DB-23), so a limit holds across
 * machines and restarts; the in-memory limiter is for unit tests and local tools.
 */
export interface RateLimiter {
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
  /** Forget a key (e.g. after a successful PIN change). */
  reset(key: string): Promise<void>;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** Fixed-window counter in process memory. */
export class InMemoryRateLimiter implements RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 100_000,
  ) {}

  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = this.now();
    let w = this.windows.get(key);
    if (!w || w.resetAt <= now) {
      if (this.windows.size >= this.maxKeys) this.sweep(now);
      w = { count: 0, resetAt: now + windowMs };
      this.windows.set(key, w);
    }
    w.count += 1;
    const allowed = w.count <= limit;
    return Promise.resolve({
      allowed,
      remaining: Math.max(0, limit - w.count),
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((w.resetAt - now) / 1000)),
    });
  }

  reset(key: string): Promise<void> {
    this.windows.delete(key);
    return Promise.resolve();
  }

  private sweep(now: number): void {
    for (const [k, w] of this.windows) if (w.resetAt <= now) this.windows.delete(k);
    // Still full: drop the oldest entries rather than grow without bound.
    for (const k of this.windows.keys()) {
      if (this.windows.size < this.maxKeys) break;
      this.windows.delete(k);
    }
  }
}

/** Limits from BE-X-07. */
export const RATE_LIMITS = {
  general: { limit: 60, windowMs: 60_000 },
  tutorTurns: { limit: 20, windowMs: 60_000 },
  uploads: { limit: 30, windowMs: 3_600_000 },
} as const;

/**
 * Client IP for unauthenticated limits and consent evidence. Used as a key only, never logged.
 * Fly sets `Fly-Client-IP` and strips any client-sent copy. `X-Forwarded-For` can be forged by
 * the client, so it is read only when the app trusts it (`TRUST_X_FORWARDED_FOR`, behind a
 * proxy that overwrites it); `trustForwardedFor` middleware stores that choice per request.
 */
export function clientIp(c: Context<AppEnv>): string {
  const fly = c.req.header('fly-client-ip');
  if (fly) return fly;
  if (c.get('trustForwardedFor') === true) {
    const xff = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (xff && xff !== '') return xff;
  }
  return 'unknown';
}

/** Marks whether `clientIp` may read `X-Forwarded-For` (from `TRUST_X_FORWARDED_FOR`). */
export function trustForwardedFor(trust: boolean): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.set('trustForwardedFor', trust);
    await next();
  };
}

/**
 * Rate-limit middleware. Keys by the authenticated subject when `authenticate` ran before it,
 * else by client IP.
 */
export function rateLimit(
  limiter: RateLimiter,
  bucket: keyof typeof RATE_LIMITS = 'general',
): MiddlewareHandler<AppEnv> {
  const { limit, windowMs } = RATE_LIMITS[bucket];
  return async (c, next) => {
    const subject = c.get('clientKey') ?? `ip:${clientIp(c)}`;
    const result = await limiter.consume(`${bucket}:${subject}`, limit, windowMs);
    if (!result.allowed) {
      c.header('Retry-After', String(result.retryAfterSeconds));
      throw new AppError('RATE_LIMITED', undefined, 'Too many requests', {
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
    await next();
  };
}
