import { describe, expect, it } from 'vitest';
import {
  hashOpaqueSecret,
  hashPin,
  newOpaqueSecret,
  opaqueSecretMatches,
  verifyPin,
} from './pin.ts';

describe('BE-AUTH-03 / BE-AUTH-09 PIN hashing', () => {
  it('BE-AUTH-03 hashes PINs with argon2id and verifies them', async () => {
    const h = await hashPin('1234');
    expect(h.startsWith('$argon2id$')).toBe(true);
    expect(h).toContain('m=19456,t=2,p=1');
    expect(h).not.toContain('1234$');
    expect(await verifyPin(h, '1234')).toBe(true);
    expect(await verifyPin(h, '12345')).toBe(false);
    expect(await verifyPin('not-a-hash', '1234')).toBe(false);
  });

  it('BE-AUTH-04 device secrets are random, stored as SHA-256 and compared in constant time', () => {
    const s = newOpaqueSecret();
    expect(s).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newOpaqueSecret()).not.toBe(s);
    const stored = hashOpaqueSecret(s);
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    expect(opaqueSecretMatches(s, stored)).toBe(true);
    expect(opaqueSecretMatches(`${s}x`, stored)).toBe(false);
    expect(opaqueSecretMatches(s, 'x')).toBe(false);
  });
});
