// [BE-CAL-02] Upsert by (connection_id, source_ref); events no longer in the source
// become `cancelled`. Pure diff; the caller runs the SQL.
import type { NormalizedEvent } from './types.ts';

export interface ExistingEventRef {
  sourceRef: string;
  status: 'proposed' | 'confirmed' | 'cancelled';
  startsAt: Date;
}

export interface SyncPlan {
  /** Insert or update by sourceRef (a cancelled row that reappears is reactivated). */
  upserts: NormalizedEvent[];
  /** Existing source refs to mark `cancelled`. */
  cancel: string[];
}

export interface PlanSyncOptions {
  /**
   * Only existing events starting at or after this instant may be cancelled. Use the
   * start of the recurrence expansion window, so past occurrences that fell out of
   * the window are kept.
   */
  cancelFrom?: Date;
}

export function planSync(
  existing: readonly ExistingEventRef[],
  incoming: readonly NormalizedEvent[],
  options: PlanSyncOptions = {},
): SyncPlan {
  const incomingRefs = new Set(incoming.map((e) => e.sourceRef));
  const cancelFrom = options.cancelFrom?.getTime() ?? Number.NEGATIVE_INFINITY;
  const cancel = existing
    .filter(
      (e) =>
        e.status !== 'cancelled' &&
        !incomingRefs.has(e.sourceRef) &&
        e.startsAt.getTime() >= cancelFrom,
    )
    .map((e) => e.sourceRef);
  return { upserts: [...incoming], cancel };
}
