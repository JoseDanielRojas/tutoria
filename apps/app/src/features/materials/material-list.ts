import type { MaterialSummary } from '@tutoria/contracts';

import { isProcessing } from './materials-api';

/** The Material tab's groups, in screen order (M03-R01). */
export const MATERIAL_GROUPS = ['review', 'processing', 'ready', 'failed'] as const;
export type MaterialGroup = (typeof MATERIAL_GROUPS)[number];

/**
 * Which group a material belongs to. A `ready` material keeps `AI_BUDGET_EXCEEDED` in `error`
 * when only its search index is pending: it is still ready (M03-R01).
 */
export function groupOf(material: MaterialSummary): MaterialGroup {
  if (material.status === 'needs_confirmation') return 'review';
  if (isProcessing(material.status)) return 'processing';
  if (material.status === 'ready') return 'ready';
  return 'failed';
}

/** The materials split by group, each newest first; empty groups are left out. */
export function groupMaterials(
  materials: readonly MaterialSummary[],
): { group: MaterialGroup; items: MaterialSummary[] }[] {
  const newestFirst = [...materials].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return MATERIAL_GROUPS.map((group) => ({
    group,
    items: newestFirst.filter((material) => groupOf(material) === group),
  })).filter(({ items }) => items.length > 0);
}

/** "How long ago" for a row: an i18n key with its count, or a date past a week. */
export type TimeAgo =
  | { key: 'justNow' }
  | { key: 'minutes' | 'hours' | 'days'; count: number }
  | { key: 'date'; iso: string };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function timeAgo(iso: string, now: number): TimeAgo {
  const age = Math.max(0, now - Date.parse(iso));
  if (age < MINUTE) return { key: 'justNow' };
  if (age < HOUR) return { key: 'minutes', count: Math.floor(age / MINUTE) };
  if (age < DAY) return { key: 'hours', count: Math.floor(age / HOUR) };
  if (age < 7 * DAY) return { key: 'days', count: Math.floor(age / DAY) };
  return { key: 'date', iso };
}
