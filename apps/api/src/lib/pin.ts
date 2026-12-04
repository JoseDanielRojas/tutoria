import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

// PINs are low-entropy: argon2id (the library default algorithm) with the OWASP parameters
// m = 19 MiB, t = 2, p = 1 (DB-11, DB-13). PINs are never logged (BE-AUTH-12).
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPin(pin: string): Promise<string> {
  return hash(pin, ARGON2_OPTIONS);
}

/** False for a wrong PIN or an unreadable hash; never throws on user input. */
export async function verifyPin(pinHash: string, pin: string): Promise<boolean> {
  try {
    return await verify(pinHash, pin);
  } catch {
    return false;
  }
}

// Device secrets and refresh tokens are 256-bit random values: a fast hash is enough
// (no brute force possible), and lookup by hash needs a deterministic one.

/** New opaque secret (base64url, 43 chars). */
export function newOpaqueSecret(): string {
  return randomBytes(32).toString('base64url');
}

export function hashOpaqueSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

/** Constant-time comparison of a secret against its stored SHA-256 hex. */
export function opaqueSecretMatches(secret: string, storedHash: string): boolean {
  const a = Buffer.from(hashOpaqueSecret(secret), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
