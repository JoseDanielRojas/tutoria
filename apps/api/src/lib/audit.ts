// Append-only audit trail of access to minors' data [DB-33]. `audit_log` is not writable by
// role `authenticated`: callers pass a service-role transaction (privileged repos, admin
// module, jobs). Metadata carries ids and counts only, never content.
import type { DB } from '@tutoria/db';
import type { Transaction } from 'kysely';

export type AuditActorRole = 'guardian' | 'student' | 'admin';

export interface AuditEntry {
  actorId: string | null;
  actorRole: AuditActorRole | null;
  familyId: string | null;
  /** e.g. `export.student`, `delete.student`, `admin.view_family`. */
  action: string;
  entityType: string;
  entityId: string | null;
  metadata?: Record<string, string | number | boolean | null | readonly string[]>;
  ipAddress?: string | null;
}

export async function writeAudit(
  tx: Transaction<DB>,
  entries: readonly AuditEntry[],
): Promise<void> {
  if (entries.length === 0) return;
  await tx
    .insertInto('audit_log')
    .values(
      entries.map((e) => ({
        actor_id: e.actorId,
        actor_role: e.actorRole,
        family_id: e.familyId,
        action: e.action,
        entity_type: e.entityType,
        entity_id: e.entityId,
        metadata: JSON.stringify(e.metadata ?? {}),
        ip_address: e.ipAddress ?? null,
      })),
    )
    .execute();
}
