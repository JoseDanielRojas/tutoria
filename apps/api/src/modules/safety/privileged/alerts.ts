// Safety alerts raised by the tutor pipeline [BE-SAF-02, BE-SAF-06]. Called by the tutoring
// module (actor `tutor`) after the classifier (BE-SAF-01) flags a student message; this module
// owns the row and the guardian notification. Service role, scoped to the student's family.
import type { SafetyCategory, SafetySeverity } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { notifyGuardians } from '../../../lib/notifications.ts';

export const MAX_EXCERPT_CHARS = 280;

const SEVERITY_RANK: Record<SafetySeverity, number> = { low: 0, medium: 1, high: 2 };
const PROTOCOL_CATEGORIES: readonly SafetyCategory[] = ['self_harm', 'abuse', 'distress'];

/**
 * Whether the guardian is notified immediately. BE-SAF-02: self_harm/abuse/distress with
 * severity ≥ medium. Conservative extension: any category at `high`.
 */
export function shouldNotifyGuardian(category: SafetyCategory, severity: SafetySeverity): boolean {
  if (severity === 'high') return true;
  return PROTOCOL_CATEGORIES.includes(category) && SEVERITY_RANK[severity] >= SEVERITY_RANK.medium;
}

export interface RaiseSafetyAlertInput {
  familyId: string;
  studentId: string;
  sessionId: string | null;
  /** The flagged `session_messages.id`, when stored. */
  messageId: string | null;
  category: SafetyCategory;
  severity: SafetySeverity;
  /** Fragment of the flagged message shown to the guardian; truncated to 280 chars. */
  excerpt: string;
}

export interface RaisedSafetyAlert {
  alertId: string;
  guardiansNotified: number;
}

/**
 * Creates the `safety_alerts` row and, per `shouldNotifyGuardian`, push notifications for every
 * guardian of the family (`high` bypasses quiet hours: `data.bypassQuietHours`, BE-NOT-03), then
 * marks the alert `guardian_notified`. One transaction; never logs the excerpt.
 */
export async function raiseSafetyAlert(
  db: Db,
  input: RaiseSafetyAlertInput,
  now: Date,
): Promise<RaisedSafetyAlert> {
  return withServiceRole(
    db,
    { actor: 'tutor', familyId: input.familyId, reason: 'safety.alert' },
    async (tx, scope) => {
      const familyId = scope.familyId ?? '';
      const alert = await tx
        .insertInto('safety_alerts')
        .values({
          family_id: familyId,
          student_id: input.studentId,
          session_id: input.sessionId,
          message_id: input.messageId,
          category: input.category,
          severity: input.severity,
          excerpt: [...input.excerpt].slice(0, MAX_EXCERPT_CHARS).join(''),
          created_at: now,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      let guardiansNotified = 0;
      if (shouldNotifyGuardian(input.category, input.severity)) {
        guardiansNotified = await notifyGuardians(tx, {
          familyId,
          type: 'safety',
          dedupeKey: `safety:${alert.id}`,
          data: {
            alertId: alert.id,
            studentId: input.studentId,
            severity: input.severity,
            bypassQuietHours: input.severity === 'high',
          },
          scheduledFor: now,
        });
        await tx
          .updateTable('safety_alerts')
          .set({ status: 'guardian_notified', notified_at: now })
          .where('id', '=', alert.id)
          .where('family_id', '=', familyId)
          .execute();
      }
      return { alertId: alert.id, guardiansNotified };
    },
  );
}
