// Creating notification rows [BE-NOT-01] [BE-NOT-02] [BE-NOT-03]. Runs inside the caller's
// transaction (worker service role or a guardian's user context); every query filters by
// family_id. Rows for disabled preferences are not created; `dedupe_key` makes it idempotent.
// Texts come from packages/i18n and never include names or content; `data` carries ids only.
import type { NotificationRecipient, NotificationType } from '@tutoria/contracts';
import type { DB } from '@tutoria/db';
import { notificationText, type NotificationTextParams } from '@tutoria/i18n';
import type { Transaction } from 'kysely';
import { isEnabled } from './preferences.ts';

type Tx = Transaction<DB>;

export interface NotificationDraft {
  recipient: NotificationRecipient;
  type: NotificationType;
  params?: NotificationTextParams;
  /** Deep-link ids (e.g. `{ screen: 'plan', studentId }`). Never content. */
  data?: Record<string, string | number | null>;
  /** Unique across all notifications; repeats are ignored. */
  dedupeKey: string;
  scheduledFor: Date;
}

/** Profile ids of the family's guardians. */
export async function guardianProfileIds(tx: Tx, familyId: string): Promise<string[]> {
  const rows = await tx
    .selectFrom('profiles')
    .select('id')
    .where('family_id', '=', familyId)
    .where('role', '=', 'guardian')
    .orderBy('created_at')
    .execute();
  return rows.map((r) => r.id);
}

/** Inserts the enabled drafts; returns how many rows were created. */
export async function enqueueNotifications(
  tx: Tx,
  familyId: string,
  drafts: readonly NotificationDraft[],
): Promise<number> {
  if (drafts.length === 0) return 0;
  const [prefs, family, profiles] = await Promise.all([
    tx
      .selectFrom('notification_preferences')
      .select(['recipient_profile_id', 'recipient_student_id', 'type', 'channel', 'enabled'])
      .where('family_id', '=', familyId)
      .execute(),
    tx.selectFrom('families').select('locale').where('id', '=', familyId).executeTakeFirst(),
    tx.selectFrom('profiles').select(['id', 'locale']).where('family_id', '=', familyId).execute(),
  ]);
  if (!family) return 0;
  const rows = drafts
    .filter((d) => isEnabled(prefs, d.recipient, d.type, 'push'))
    .map((d) => {
      const r = d.recipient;
      const locale =
        r.kind === 'guardian'
          ? (profiles.find((p) => p.id === r.profileId)?.locale ?? family.locale)
          : family.locale;
      const text = notificationText(locale, d.type, d.params);
      return {
        family_id: familyId,
        recipient_profile_id: d.recipient.kind === 'guardian' ? d.recipient.profileId : null,
        recipient_student_id: d.recipient.kind === 'student' ? d.recipient.studentId : null,
        channel: 'push' as const,
        type: d.type,
        title: text.title,
        body: text.body,
        data: JSON.stringify({ type: d.type, ...d.data }),
        dedupe_key: d.dedupeKey,
        scheduled_for: d.scheduledFor,
      };
    });
  if (rows.length === 0) return 0;
  const inserted = await tx
    .insertInto('notifications')
    .values(rows)
    .onConflict((oc) => oc.column('dedupe_key').doNothing())
    .returning('id')
    .execute();
  return inserted.length;
}

/** Spanish display name of the subject of an objective's topic (for notification texts). */
export async function subjectNameOfObjective(
  tx: Tx,
  familyId: string,
  objectiveId: string,
): Promise<string | null> {
  const row = await tx
    .selectFrom('learning_objectives as lo')
    .innerJoin('topics as t', 't.id', 'lo.topic_id')
    .innerJoin('subjects as s', 's.id', 't.subject_id')
    .select('s.name_es')
    .where('lo.family_id', '=', familyId)
    .where('lo.id', '=', objectiveId)
    .executeTakeFirst();
  return row?.name_es ?? null;
}
