// Guardian notifications created by the server (safety alerts BE-SAF-02, budget BE-AI-04).
// Rows are written as `scheduled`; the M10 dispatcher (`notify.dispatch`, BE-NOT-03) sends
// them. `dedupe_key` makes every call idempotent. Callers pass a service-role transaction
// already scoped to `familyId` (DB-04). Texts come from packages/i18n and never contain
// student content.
import type { DB } from '@tutoria/db';
import { notificationText, type ServerNotificationType } from '@tutoria/i18n';
import type { Transaction } from 'kysely';

export interface GuardianNotification {
  familyId: string;
  type: ServerNotificationType;
  /** Unique per event; the recipient profile id is appended. */
  dedupeKey: string;
  /** Deep-link data: ids and flags only. */
  data: Record<string, string | boolean | null>;
  scheduledFor: Date;
}

/** Notifies every guardian of the family by push. Returns the number of new rows. */
export async function notifyGuardians(
  tx: Transaction<DB>,
  n: GuardianNotification,
): Promise<number> {
  const guardians = await tx
    .selectFrom('profiles')
    .select(['id', 'locale'])
    .where('family_id', '=', n.familyId)
    .where('role', '=', 'guardian')
    .execute();
  if (guardians.length === 0) return 0;
  const rows = await tx
    .insertInto('notifications')
    .values(
      guardians.map((g) => {
        const text = notificationText(g.locale, n.type);
        return {
          family_id: n.familyId,
          recipient_profile_id: g.id,
          channel: 'push' as const,
          type: n.type,
          title: text.title,
          body: text.body,
          data: JSON.stringify(n.data),
          dedupe_key: `${n.dedupeKey}:${g.id}`,
          scheduled_for: n.scheduledFor,
        };
      }),
    )
    .onConflict((oc) => oc.column('dedupe_key').doNothing())
    .returning('id')
    .execute();
  return rows.length;
}
