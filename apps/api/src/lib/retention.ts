// Retention settings (`app_settings.retention`, DB-30): readable by every role.
import type { DB } from '@tutoria/db';
import type { Kysely, Transaction } from 'kysely';
import { z } from 'zod';

export const RetentionSettings = z.object({
  /** Days between `families.closed_at` and the hard delete (DB-30). */
  closedFamilyDays: z.number().int().min(1).max(3650).default(90),
  /** Lifetime of an export download link and of the export object (§4 Privacy). */
  exportLinkHours: z.number().int().min(1).max(168).default(24),
});
export type RetentionSettings = z.infer<typeof RetentionSettings>;

export const DEFAULT_RETENTION: RetentionSettings = RetentionSettings.parse({});

export async function readRetention(db: Kysely<DB> | Transaction<DB>): Promise<RetentionSettings> {
  const row = await db
    .selectFrom('app_settings')
    .select('value')
    .where('key', '=', 'retention')
    .executeTakeFirst();
  const parsed = RetentionSettings.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_RETENTION;
}

const HOUR_MS = 3_600_000;

/** When an export finished at `completedAt` stops being downloadable. */
export function exportExpiresAt(completedAt: Date, settings: RetentionSettings): Date {
  return new Date(completedAt.getTime() + settings.exportLinkHours * HOUR_MS);
}

/** When a family closed at `closedAt` is purged. */
export function purgeAfter(closedAt: Date, settings: RetentionSettings): Date {
  return new Date(closedAt.getTime() + settings.closedFamilyDays * 24 * HOUR_MS);
}
