// Safety alerts (specs/backend.md §10, BE-SAF-02, BE-SAF-06). Contract change: reviewed by both
// developers.
import { z } from 'zod';
import { Id, IsoDateTime } from '../m1/common.ts';

/** Classifier categories (BE-SAF-01) stored in `safety_alerts.category`. */
export const SafetyCategory = z.enum([
  'distress',
  'self_harm',
  'abuse',
  'bullying',
  'inappropriate_content',
  'personal_data',
  'off_topic',
]);
export type SafetyCategory = z.infer<typeof SafetyCategory>;

/** DB `safety_severity`. */
export const SafetySeverity = z.enum(['low', 'medium', 'high']);
export type SafetySeverity = z.infer<typeof SafetySeverity>;

/** DB `safety_status`. */
export const SafetyAlertStatus = z.enum(['open', 'guardian_notified', 'reviewed']);
export type SafetyAlertStatus = z.infer<typeof SafetyAlertStatus>;

/**
 * A safety alert as the guardian sees it (FE-ALR-01). `excerpt` is the flagged fragment of the
 * child's message (≤ 280 chars); reading alerts is audit logged (BE-SAF-05, DB-33).
 */
export const SafetyAlert = z.object({
  id: Id,
  studentId: Id,
  sessionId: Id.nullable(),
  category: SafetyCategory,
  severity: SafetySeverity,
  status: SafetyAlertStatus,
  excerpt: z.string(),
  notifiedAt: IsoDateTime.nullable(),
  reviewedAt: IsoDateTime.nullable(),
  createdAt: IsoDateTime,
});
export type SafetyAlert = z.infer<typeof SafetyAlert>;

/** `GET /v1/safety-alerts` query. Default: every alert, newest first, at most 100. */
export const SafetyAlertQuery = z
  .object({
    status: SafetyAlertStatus.optional(),
    studentId: Id.optional(),
  })
  .strict();
export type SafetyAlertQuery = z.infer<typeof SafetyAlertQuery>;

export const SafetyAlertList = z.object({ alerts: z.array(SafetyAlert) });
export type SafetyAlertList = z.infer<typeof SafetyAlertList>;

/** `PATCH /v1/safety-alerts/:id`: the only change allowed is marking it reviewed. */
export const UpdateSafetyAlertRequest = z.object({ status: z.literal('reviewed') }).strict();
export type UpdateSafetyAlertRequest = z.infer<typeof UpdateSafetyAlertRequest>;
