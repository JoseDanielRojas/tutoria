// Encryption for `integration_secrets.ciphertext` [DB-34] (CLAUDE.md: secrets only there,
// encrypted with TOKEN_ENCRYPTION_KEY). AES-256-GCM, random 96-bit IV, 128-bit tag.
// Layout: iv (12) || tag (16) || ciphertext. Associated data binds the ciphertext to its row
// (`owner_table:owner_id:family_id`), so a ciphertext copied to another row does not decrypt.
//
// TOKEN_ENCRYPTION_KEY: one base64 32-byte key (key_version 1), or a comma-separated list of
// `<version>:<base64 key>` where the first entry is the current key and the others are kept to
// decrypt rows written before a rotation (BE §15, `key_version`).
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface EncryptedSecret {
  ciphertext: Buffer;
  keyVersion: number;
}

export interface SecretBox {
  readonly currentVersion: number;
  encrypt(plaintext: string, aad: string): EncryptedSecret;
  decrypt(secret: EncryptedSecret, aad: string): string;
}

export class SecretKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SecretKeyError';
  }
}

function decodeKey(b64: string): Buffer {
  const key = Buffer.from(b64.trim(), 'base64');
  if (key.length !== 32) throw new SecretKeyError('encryption key must be 32 bytes (base64)');
  return key;
}

/** Parses TOKEN_ENCRYPTION_KEY. Error messages never contain key material. */
export function parseEncryptionKeys(raw: string): Map<number, Buffer> {
  const keys = new Map<number, Buffer>();
  const entries = raw
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e !== '');
  if (entries.length === 0) throw new SecretKeyError('empty encryption key');
  for (const entry of entries) {
    const match = /^(\d{1,4}):(.+)$/.exec(entry);
    const version = match ? Number(match[1]) : 1;
    const key = decodeKey(match ? (match[2] ?? '') : entry);
    if (version < 1 || version > 32767 || keys.has(version)) {
      throw new SecretKeyError('invalid or duplicate key version');
    }
    keys.set(version, key);
  }
  return keys;
}

/** SecretBox over versioned keys; the first key of the map encrypts. */
export function createSecretBox(keys: Map<number, Buffer>): SecretBox {
  const first = keys.entries().next();
  if (first.done) throw new SecretKeyError('no encryption key');
  const [currentVersion, currentKey] = first.value;
  return {
    currentVersion,
    encrypt(plaintext, aad) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv('aes-256-gcm', currentKey, iv);
      cipher.setAAD(Buffer.from(aad, 'utf8'));
      const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      return {
        ciphertext: Buffer.concat([iv, cipher.getAuthTag(), body]),
        keyVersion: currentVersion,
      };
    },
    decrypt(secret, aad) {
      const key = keys.get(secret.keyVersion);
      if (!key) throw new SecretKeyError('unknown key version');
      const data = secret.ciphertext;
      if (data.length < IV_BYTES + TAG_BYTES) throw new SecretKeyError('ciphertext too short');
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, IV_BYTES));
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return Buffer.concat([
        decipher.update(data.subarray(IV_BYTES + TAG_BYTES)),
        decipher.final(),
      ]).toString('utf8');
    },
  };
}

/** SecretBox from the env value; a random ephemeral key when unset (development/tests only). */
export function secretBoxFromEnv(raw: string | undefined): { box: SecretBox; ephemeral: boolean } {
  if (raw === undefined) {
    return { box: createSecretBox(new Map([[1, randomBytes(32)]])), ephemeral: true };
  }
  return { box: createSecretBox(parseEncryptionKeys(raw)), ephemeral: false };
}

/** Associated data for an integration secret row. */
export function secretAad(ownerTable: string, ownerId: string, familyId: string): string {
  return `${ownerTable}:${ownerId}:${familyId}`;
}
