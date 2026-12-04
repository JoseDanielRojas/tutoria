import { randomUUID } from 'node:crypto';
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';

/** Student access tokens [BE-X-02]: EdDSA (Ed25519), `iss=tutoria-api`, 15 minutes. */
export const STUDENT_TOKEN_ISSUER = 'tutoria-api';
export const STUDENT_TOKEN_AUDIENCE = 'tutoria-api';
export const STUDENT_TOKEN_TTL_SECONDS = 15 * 60;

export interface StudentTokenKeys {
  privateKey: KeyObject;
  publicKey: KeyObject;
}

/** Loads the Ed25519 key pair from a PKCS#8 PEM (`STUDENT_TOKEN_PRIVATE_KEY`, `\n` escapes allowed). */
export function studentKeysFromPem(pem: string): StudentTokenKeys {
  const privateKey = createPrivateKey(pem.replace(/\\n/g, '\n'));
  if (privateKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('STUDENT_TOKEN_PRIVATE_KEY must be an Ed25519 key');
  }
  return { privateKey, publicKey: createPublicKey(privateKey) };
}

/** Ephemeral key pair for tests and local development (tokens die with the process). */
export function generateStudentKeys(): StudentTokenKeys {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privateKey, publicKey };
}

export const StudentTokenPayload = z.object({
  sub: z.guid(),
  fam: z.guid(),
  did: z.guid(),
  typ: z.literal('student'),
  iat: z.number(),
  exp: z.number(),
});
export type StudentTokenPayload = z.infer<typeof StudentTokenPayload>;

export interface StudentTokenSubject {
  studentId: string;
  familyId: string;
  deviceId: string;
}

export async function signStudentToken(
  keys: StudentTokenKeys,
  subject: StudentTokenSubject,
  now: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + STUDENT_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ fam: subject.familyId, did: subject.deviceId, typ: 'student' })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setIssuer(STUDENT_TOKEN_ISSUER)
    .setAudience(STUDENT_TOKEN_AUDIENCE)
    .setSubject(subject.studentId)
    .setJti(randomUUID())
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(keys.privateKey);
  return { token, expiresAt: new Date(exp * 1000) };
}

/** Verifies signature, issuer, audience and expiry. Throws on any failure. */
export async function verifyStudentToken(
  keys: StudentTokenKeys,
  token: string,
  now: Date,
): Promise<StudentTokenPayload> {
  const { payload } = await jwtVerify(token, keys.publicKey, {
    issuer: STUDENT_TOKEN_ISSUER,
    audience: STUDENT_TOKEN_AUDIENCE,
    algorithms: ['EdDSA'],
    currentDate: now,
  });
  return StudentTokenPayload.parse(payload);
}
