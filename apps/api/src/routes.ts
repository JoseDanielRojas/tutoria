import { Hono } from 'hono';
import type { ApiDeps } from './deps.ts';
import type { AppEnv } from './lib/hono-env.ts';

/** All `/v1` modules [BE-X-01]. Each module applies its own auth, rate limit and idempotency. */
export function v1Routes(_api: ApiDeps): Hono<AppEnv> {
  const v1 = new Hono<AppEnv>();
  return v1;
}
