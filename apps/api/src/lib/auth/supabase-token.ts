import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';

/** How Supabase guardian JWTs are verified [BE-X-02]. */
export interface SupabaseTokenConfig {
  /** JWKS key resolver: `createRemoteJWKSet(SUPABASE_JWKS_URL)` in prod, a local set in tests. */
  getKey: JWTVerifyGetKey;
  /** Expected `iss` (`${SUPABASE_URL}/auth/v1`); skipped when undefined. */
  issuer?: string;
}

export function remoteSupabaseKeys(jwksUrl: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(jwksUrl));
}

export const SupabaseTokenPayload = z.object({
  sub: z.guid(),
  iat: z.number(),
  exp: z.number(),
  role: z.literal('authenticated'),
  email: z.string().optional(),
  /** Authentication methods with their sign-in time (epoch seconds). */
  amr: z.array(z.object({ method: z.string(), timestamp: z.number() })).optional(),
  user_metadata: z.record(z.string(), z.unknown()).optional(),
});
export type SupabaseTokenPayload = z.infer<typeof SupabaseTokenPayload>;

export async function verifySupabaseToken(
  config: SupabaseTokenConfig,
  token: string,
  now: Date,
): Promise<SupabaseTokenPayload> {
  const { payload } = await jwtVerify(token, config.getKey, {
    audience: 'authenticated',
    ...(config.issuer === undefined ? {} : { issuer: config.issuer }),
    algorithms: ['ES256', 'RS256', 'EdDSA'],
    currentDate: now,
  });
  return SupabaseTokenPayload.parse(payload);
}

/**
 * When the user last actually signed in (epoch seconds). Prefers the `amr` timestamps, because
 * `iat` also moves on every silent token refresh; falls back to `iat` (BE-AUTH-09).
 */
export function lastSignInAt(payload: SupabaseTokenPayload): number {
  const stamps = (payload.amr ?? []).map((a) => a.timestamp);
  return stamps.length > 0 ? Math.max(...stamps) : payload.iat;
}

/** Name from the Supabase user metadata (OAuth providers), if any. */
export function metadataName(payload: SupabaseTokenPayload): string | null {
  const meta = payload.user_metadata ?? {};
  for (const key of ['full_name', 'name']) {
    const value = meta[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim().slice(0, 80);
  }
  return null;
}
