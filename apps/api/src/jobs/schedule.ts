// "Nightly in the family timezone" (specs/backend.md §14, BE-X-09): hourly crons pick the
// families whose local hour matches. Cross-family read of ids and timezones only.
import { withServiceRole } from '@tutoria/db/service';
import { formatInTimeZone } from 'date-fns-tz';
import type { WorkerDeps } from './deps.ts';

export function localHour(now: Date, timezone: string): number {
  return Number(formatInTimeZone(now, timezone, 'H'));
}

/** Open (not closed) families whose local time is in `hour`. */
export async function familiesAtLocalHour(
  deps: WorkerDeps,
  hour: number,
  reason: string,
): Promise<{ id: string; timezone: string }[]> {
  const now = deps.now();
  const families = await withServiceRole(
    deps.db,
    { actor: 'worker', familyId: null, reason },
    (tx) =>
      tx.selectFrom('families').select(['id', 'timezone']).where('closed_at', 'is', null).execute(),
  );
  return families.filter((f) => {
    try {
      return localHour(now, f.timezone) === hour;
    } catch {
      return false;
    }
  });
}
