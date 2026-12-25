// Job `retention.purge` (daily) [BE-PRV-03, BE-PRV-01, DB-30]:
//   * families closed more than `closedFamilyDays` ago → `delete.family` (inline, one by one);
//   * export ZIPs older than `exportLinkHours` → object removed, `result_path` cleared;
//   * expired rate-limit windows and idempotency entries (DB-23) → deleted.
// Cross-family maintenance (service scope without family); every write is then scoped to one
// family. Idempotent.
import { withServiceRole } from '@tutoria/db/service';
import { safeErrorFields } from '../lib/logger.ts';
import { readRetention } from '../lib/retention.ts';
import { BUCKETS, familyObject } from '../lib/storage.ts';
import { purgeExpiredLimits } from '../modules/limits/privileged/pg-limits.ts';
import { handleDeleteFamily } from './delete-family.ts';
import type { JobDeps } from './deps.ts';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export interface RetentionPurgeResult {
  familiesDeleted: number;
  familiesFailed: number;
  exportsExpired: number;
  rateLimitsPurged: number;
  idempotencyKeysPurged: number;
}

export async function handleRetentionPurge(deps: JobDeps): Promise<RetentionPurgeResult> {
  const now = deps.now();
  const maintenance = { actor: 'worker', familyId: null, reason: 'retention.purge' } as const;
  const { families, exports } = await withServiceRole(deps.db, maintenance, async (tx) => {
    const settings = await readRetention(tx);
    return {
      families: await tx
        .selectFrom('families')
        .select('id')
        .where('closed_at', '<=', new Date(now.getTime() - settings.closedFamilyDays * DAY_MS))
        .orderBy('closed_at')
        .limit(500)
        .execute(),
      exports: await tx
        .selectFrom('data_requests')
        .select(['id', 'family_id', 'result_path'])
        .where('kind', '=', 'export')
        .where('status', '=', 'done')
        .where('result_path', 'is not', null)
        .where('completed_at', '<=', new Date(now.getTime() - settings.exportLinkHours * HOUR_MS))
        .limit(1000)
        .execute(),
    };
  });

  let familiesDeleted = 0;
  let familiesFailed = 0;
  for (const f of families) {
    try {
      if ((await handleDeleteFamily(deps, { familyId: f.id })) === 'deleted') familiesDeleted += 1;
    } catch (err) {
      // One family failing must not block the others; the next run retries it.
      familiesFailed += 1;
      deps.logger.error(
        { familyId: f.id, ...safeErrorFields(err) },
        'retention.purge family failed',
      );
    }
  }

  let exportsExpired = 0;
  for (const e of exports) {
    const object = familyObject(e.result_path ?? '', BUCKETS.exports, e.family_id);
    if (object) await deps.storage.remove([object]);
    await withServiceRole(
      deps.db,
      { actor: 'worker', familyId: e.family_id, reason: 'retention.purge' },
      (tx, scope) =>
        tx
          .updateTable('data_requests')
          .set({ result_path: null })
          .where('id', '=', e.id)
          .where('family_id', '=', scope.familyId ?? '')
          .execute(),
    );
    exportsExpired += 1;
  }

  const limits = await purgeExpiredLimits(deps.db, now);
  const result = {
    familiesDeleted,
    familiesFailed,
    exportsExpired,
    rateLimitsPurged: limits.rateLimits,
    idempotencyKeysPurged: limits.idempotencyKeys,
  };
  deps.logger.info(result, 'retention.purge done');
  return result;
}
