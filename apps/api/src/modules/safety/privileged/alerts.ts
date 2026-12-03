// Safety alerts raised outside a tutor turn [BE-SAF-02, BE-SAF-06]. A tutor turn stores its alerts
// in the same transaction as the flagged message (tutoring/privileged/turn-store.ts commitTurn);
// both follow the routing rule in lib/safety-policy.ts. Service role, actor `tutor`, scoped to
// the student's family.
import type { SafetyCategory, SafetySeverity } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { notifyGuardians } from '../../../lib/notifications.ts';
import { shouldNotifyGuardian } from '../../../lib/safety-policy.ts';

export const MAX_EXCERPT_CHARS = 280;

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
