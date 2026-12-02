// Test helpers: a local Supabase-like JWKS and token signer (never used in production).
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import type { SupabaseTokenConfig } from '../lib/auth/supabase-token.ts';

export const TEST_SUPABASE_ISSUER = 'http://127.0.0.1:54321/auth/v1';

export interface GuardianTokenOptions {
  sub: string;
  email?: string;
  /** Issued-at, epoch seconds. Default: now. */
  iat?: number;
  amr?: { method: string; timestamp: number }[];
  name?: string;
  audience?: string;
  expiresInSeconds?: number;
}

export interface TestSupabase {
  config: SupabaseTokenConfig;
  sign(options: GuardianTokenOptions): Promise<string>;
}

export async function createTestSupabase(
  now: () => Date = () => new Date(),
): Promise<TestSupabase> {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'ES256', use: 'sig' };
  const getKey = createLocalJWKSet({ keys: [jwk] });
  const sign = (o: GuardianTokenOptions): Promise<string> =>
    signWith(privateKey, o, Math.floor(now().getTime() / 1000));
  return { config: { getKey, issuer: TEST_SUPABASE_ISSUER }, sign };
}

async function signWith(key: CryptoKey, o: GuardianTokenOptions, nowSec: number): Promise<string> {
  const iat = o.iat ?? nowSec;
  return new SignJWT({
    role: 'authenticated',
    ...(o.email === undefined ? {} : { email: o.email }),
    ...(o.amr === undefined ? {} : { amr: o.amr }),
    user_metadata: o.name === undefined ? {} : { full_name: o.name },
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key', typ: 'JWT' })
    .setIssuer(TEST_SUPABASE_ISSUER)
    .setAudience(o.audience ?? 'authenticated')
    .setSubject(o.sub)
    .setIssuedAt(iat)
    .setExpirationTime(iat + (o.expiresInSeconds ?? 3600))
    .sign(key);
}
