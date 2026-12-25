import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSecretBox, parseEncryptionKeys, secretBoxFromEnv } from './secret-box.ts';

const k = () => randomBytes(32).toString('base64');

describe('secret box [DB-34]', () => {
  it('DB-34 round-trips with AES-256-GCM and binds the associated data', () => {
    const { box } = secretBoxFromEnv(k());
    const enc = box.encrypt(
      'https://example.com/private.ics?token=abc',
      'calendar_connections:1:f',
    );
    expect(enc.keyVersion).toBe(1);
    expect(enc.ciphertext.toString('utf8')).not.toContain('token=abc');
    expect(box.decrypt(enc, 'calendar_connections:1:f')).toBe(
      'https://example.com/private.ics?token=abc',
    );
    expect(() => box.decrypt(enc, 'calendar_connections:2:f')).toThrow();
  });

  it('DB-34 random IV: same plaintext gives different ciphertexts', () => {
    const { box } = secretBoxFromEnv(k());
    expect(box.encrypt('x', 'a').ciphertext.equals(box.encrypt('x', 'a').ciphertext)).toBe(false);
  });

  it('BE §15 key rotation: the first key encrypts, older versions still decrypt', () => {
    const v1 = k();
    const v2 = k();
    const old = createSecretBox(parseEncryptionKeys(v1));
    const enc = old.encrypt('secret', 'aad');
    const rotated = createSecretBox(parseEncryptionKeys(`2:${v2},1:${v1}`));
    expect(rotated.currentVersion).toBe(2);
    expect(rotated.decrypt(enc, 'aad')).toBe('secret');
    expect(rotated.encrypt('n', 'aad').keyVersion).toBe(2);
  });

  it('DB-34 rejects keys that are not 32 bytes, without echoing them', () => {
    expect(() => parseEncryptionKeys('c2hvcnQ=')).toThrow(/32 bytes/);
    try {
      parseEncryptionKeys('c2hvcnQ=');
    } catch (err) {
      expect(String(err)).not.toContain('c2hvcnQ=');
    }
  });
});
