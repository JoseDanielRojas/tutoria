// audit_log for a guardian reading a child's conversation (BE-SAF-05, DB-33). audit_log is
// read-only for guardians under RLS, so the row is written with the service role, scoped to the
// guardian's own family.
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';

export async function auditConversationRead(
  db: Db,
  args: { familyId: string; profileId: string; sessionId: string; studentId: string },
): Promise<void> {
  await withServiceRole(
    db,
    { actor: 'tutor', familyId: args.familyId, reason: 'audit.read_conversation' },
    (tx, s) =>
      tx
        .insertInto('audit_log')
        .values({
          actor_id: args.profileId,
          actor_role: 'guardian',
          family_id: s.familyId,
          action: 'read.conversation',
          entity_type: 'tutoring_session',
          entity_id: args.sessionId,
          metadata: JSON.stringify({ studentId: args.studentId }),
        })
        .execute(),
  );
}
