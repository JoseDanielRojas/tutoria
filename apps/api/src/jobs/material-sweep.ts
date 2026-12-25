// Job `material.sweep` (every 5 minutes): recovers material jobs that were never sent (the API
// enqueues after commit and only logs a failed send) or must run again, and fails materials stuck
// in `processing` after pg-boss gave up (e.g. the worker died on the last attempt).
// Cross-family maintenance: service role without a family (ServiceScope familyId null).
import { withServiceRole } from '@tutoria/db/service';
import { sql } from 'kysely';
import { QUEUES } from '../lib/jobs.ts';
import { safeErrorFields } from '../lib/logger.ts';
import type { JobDeps } from './common.ts';

/** Grace period before a material is considered stranded. */
const STALE_MS = 2 * 60_000;
/**
 * A material still `processing` this long after creation has outlived every extract attempt
 * (4 attempts × 120 s plus backoff, §14) by far.
 */
const STUCK_PROCESSING_MS = 6 * 3600_000;
const BATCH = 200;

export async function runMaterialSweep(deps: JobDeps): Promise<void> {
  const now = deps.now();
  const stale = new Date(now.getTime() - STALE_MS);
  const stuck = new Date(now.getTime() - STUCK_PROCESSING_MS);
  const scope = { actor: 'worker', familyId: null, reason: 'material.sweep' } as const;

  const { toExtract, toEmbed, failed } = await withServiceRole(deps.db, scope, async (tx) => {
    const failedRows = await tx
      .updateTable('materials')
      .set({ status: 'failed', error: 'INTERNAL' })
      .where('status', '=', 'processing')
      .where('created_at', '<', stuck)
      .returning(['id', 'family_id'])
      .execute();
    const extract = await tx
      .selectFrom('materials')
      .select(['id', 'family_id'])
      .where('status', '=', 'uploaded')
      .where('created_at', '<', stale)
      .orderBy('created_at')
      .limit(BATCH)
      .execute();
    // Embedding: never ran (no error), or stopped by the budget and the family is under budget
    // again. Other final errors are not retried automatically (they would spend again).
    const embed = await tx
      .selectFrom('materials as m')
      .innerJoin('families as f', 'f.id', 'm.family_id')
      .select(['m.id', 'm.family_id'])
      .where('m.status', '=', 'ready')
      .where('m.embedded_at', 'is', null)
      .where('m.confirmed_at', '<', stale)
      .where((eb) =>
        eb.or([
          eb('m.error', 'is', null),
          eb.and([
            eb('m.error', '=', 'AI_BUDGET_EXCEEDED'),
            eb(
              'f.ai_monthly_budget_usd',
              '>',
              sql<string>`coalesce((select sum(u.cost_usd) from ai_usage u
                where u.family_id = m.family_id
                  and u.created_at >= date_trunc('month', ${now}::timestamptz at time zone 'UTC') at time zone 'UTC'), 0)`,
            ),
          ]),
        ]),
      )
      .orderBy('m.confirmed_at')
      .limit(BATCH)
      .execute();
    return { toExtract: extract, toEmbed: embed, failed: failedRows };
  });

  const send = async (
    queue: typeof QUEUES.materialExtract | typeof QUEUES.materialEmbed,
    row: { id: string; family_id: string },
  ) => {
    try {
      await deps.jobs.send(
        queue,
        { materialId: row.id, familyId: row.family_id },
        { singletonKey: row.id },
      );
    } catch (err) {
      deps.logger.warn({ materialId: row.id, queue, ...safeErrorFields(err) }, 'sweep send failed');
    }
  };
  for (const row of toExtract) await send(QUEUES.materialExtract, row);
  for (const row of toEmbed) await send(QUEUES.materialEmbed, row);
  deps.logger.info(
    { extract: toExtract.length, embed: toEmbed.length, failed: failed.length },
    'material.sweep done',
  );
}
