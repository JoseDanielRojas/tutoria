// Stable source references for sources without ids (CSV rows, iCal events without
// UID, manual events) so a re-import updates instead of duplicating [BE-CAL-02].
import { createHash } from 'node:crypto';

export function hashSourceRef(prefix: string, parts: readonly string[]): string {
  const digest = createHash('sha256').update(parts.join('\u001f')).digest('hex');
  return `${prefix}:${digest.slice(0, 32)}`;
}
