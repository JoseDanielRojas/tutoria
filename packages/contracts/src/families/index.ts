// Family settings (specs/backend.md §4 Account: `PATCH /v1/families/me`, BE-X-09).
// Contract change: reviewed by both developers (CLAUDE.md).
import { z } from 'zod';
import { TimeZone } from '../m1/common.ts';
import { LocalTime } from '../planner/index.ts';

/**
 * `PATCH /v1/families/me` (guardian): name, timezone and quiet hours (local `HH:mm`, may wrap
 * midnight). Responds with the updated `Family` (see `GET /v1/me`).
 */
export const UpdateFamilyRequest = z
  .object({
    name: z.string().trim().min(1).max(80),
    timezone: TimeZone,
    quietHoursStart: LocalTime,
    quietHoursEnd: LocalTime,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Empty update');
export type UpdateFamilyRequest = z.infer<typeof UpdateFamilyRequest>;
