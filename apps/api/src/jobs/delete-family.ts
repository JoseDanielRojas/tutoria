// Job `delete.family` [BE-PRV-03, DB-30, DB-35]: hard-deletes a closed family whose retention
// period has passed. Storage first (`materials/{family_id}/`, `exports/{family_id}/`), then
// `delete from families` (every tenant table cascades; `ai_usage.family_id` is set null by its
// FK). `audit_log` has no FK, so the `delete.family` row survives as the record.
// Refuses a family that is not closed or still inside its retention period.
import { withServiceRole } from '@tutoria/db/service';
import { writeAudit } from '../lib/audit.ts';
import { purgeAfter, readRetention } from '../lib/retention.ts';
import { BUCKETS, removePrefix } from '../lib/storage.ts';
import type { FamilyJob, JobDeps } from './deps.ts';

export type DeleteFamilyResult = 'deleted' | 'not_found' | 'not_due';

export async function handleDeleteFamily(
  deps: JobDeps,
  job: FamilyJob,
): Promise<DeleteFamilyResult> {
  const { familyId } = job;
  const scope = { actor: 'worker', familyId, reason: 'delete.family' } as const;
  const now = deps.now();

  const due = await withServiceRole(deps.db, scope, async (tx) => {
    const family = await tx
      .selectFrom('families')
      .select('closed_at')
      .where('id', '=', familyId)
      .executeTakeFirst();
    if (!family) return 'not_found' as const;
    if (family.closed_at === null) return 'not_due' as const;
    const settings = await readRetention(tx);
    return purgeAfter(family.closed_at, settings).getTime() <= now.getTime() ? true : 'not_due';
  });
  if (due !== true) {
    deps.logger.info({ familyId, result: due }, 'delete.family skipped');
    return due;
  }

  // Every private bucket keys objects by family id first (lib/storage.ts BUCKETS).
  let objects = 0;
  for (const bucket of Object.values(BUCKETS)) {
    objects += await removePrefix(deps.storage, bucket, `${familyId}/`);
  }

  await withServiceRole(deps.db, scope, async (tx, s) => {
    const fam = s.familyId ?? '';
    const counts = await tx
      .selectFrom('families')
      .select((eb) => [
        eb
          .selectFrom('students')
          .select(eb.fn.countAll<string>().as('n'))
          .where('family_id', '=', fam)
          .as('students'),
        eb
          .selectFrom('profiles')
          .select(eb.fn.countAll<string>().as('n'))
          .where('family_id', '=', fam)
          .as('guardians'),
      ])
      .where('id', '=', fam)
      .executeTakeFirst();
    await tx
      .deleteFrom('families')
      .where('id', '=', fam)
      .where('closed_at', 'is not', null)
      .execute();
    await writeAudit(tx, [
      {
        actorId: null,
        actorRole: null,
        familyId: fam,
        action: 'delete.family',
        entityType: 'family',
        entityId: fam,
        metadata: {
          storageObjects: objects,
          students: Number(counts?.students ?? 0),
          guardians: Number(counts?.guardians ?? 0),
        },
      },
    ]);
  });
  deps.logger.info({ familyId, storageObjects: objects }, 'delete.family done');
  return 'deleted';
}
