// Student sessions on a paired device (BE-AUTH-05, BE-AUTH-06). Contract change: reviewed by both developers.
import { z } from 'zod';
import { Id, IsoDateTime, Pin } from './common.ts';

/** `POST /v1/student-sessions` body (no Authorization header: the device secret authenticates). */
export const StudentSessionRequest = z
  .object({
    deviceId: Id,
    deviceSecret: z.string().min(32).max(200),
    studentId: Id,
    pin: Pin,
  })
  .strict();
export type StudentSessionRequest = z.infer<typeof StudentSessionRequest>;

/** `POST /v1/student-sessions/refresh` body. The refresh token is single-use (rotated). */
export const StudentRefreshRequest = z
  .object({ refreshToken: z.string().min(32).max(200) })
  .strict();
export type StudentRefreshRequest = z.infer<typeof StudentRefreshRequest>;

/** Response of both `POST /v1/student-sessions` and `POST /v1/student-sessions/refresh`. */
export const StudentSessionResponse = z.object({
  /** EdDSA JWT, `iss=tutoria-api`, valid 15 minutes (BE-X-02). */
  accessToken: z.string(),
  accessTokenExpiresAt: IsoDateTime,
  refreshToken: z.string(),
  refreshTokenExpiresAt: IsoDateTime,
  studentId: Id,
});
export type StudentSessionResponse = z.infer<typeof StudentSessionResponse>;
