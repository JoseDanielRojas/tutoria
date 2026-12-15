// Guardian PIN (BE-AUTH-09, BE-AUTH-10). Contract change: reviewed by both developers.
import { z } from 'zod';
import { Pin } from './common.ts';

/**
 * `PUT /v1/me/pin` body. First set: `pin` only. Change: `currentPin`, or no `currentPin` with a
 * sign-in ≤ 5 min ago (else `RECENT_AUTH_REQUIRED`), the "Olvidé mi PIN" path (M01-R13).
 */
export const GuardianPinRequest = z.object({ pin: Pin, currentPin: Pin.optional() }).strict();
export type GuardianPinRequest = z.infer<typeof GuardianPinRequest>;

/** `POST /v1/me/pin/verify` body; send the paired device id in the `X-Device-Id` header. */
export const GuardianPinVerify = z.object({ pin: Pin }).strict();
export type GuardianPinVerify = z.infer<typeof GuardianPinVerify>;

/** `POST /v1/me/pin/verify` success. A wrong PIN is `PIN_INCORRECT`, a lockout `PIN_LOCKED`. */
export const GuardianPinVerifyResponse = z.object({ ok: z.literal(true) });
export type GuardianPinVerifyResponse = z.infer<typeof GuardianPinVerifyResponse>;

/** Header carrying the paired device id for `POST /v1/me/pin/verify`. */
export const DEVICE_ID_HEADER = 'X-Device-Id';
