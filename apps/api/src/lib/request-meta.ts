import { isIP } from 'node:net';
import type { Context } from 'hono';
import type { AppEnv } from './hono-env.ts';
import { clientIp } from './rate-limit.ts';

/** Evidence stored with a consent decision (DB-10). Stored in the DB only, never logged. */
export interface ConsentEvidence {
  ipAddress: string | null;
  userAgent: string | null;
}

export function consentEvidence(c: Context<AppEnv>): ConsentEvidence {
  const ip = clientIp(c);
  const ua = c.req.header('user-agent');
  return {
    ipAddress: isIP(ip) === 0 ? null : ip,
    userAgent: ua === undefined || ua === '' ? null : ua.slice(0, 256),
  };
}
