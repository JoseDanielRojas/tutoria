// Manual events entered by a guardian [BE-CAL-01]. Wall-clock dates in the family
// timezone are validated with Zod and normalized to UTC.
import { hashSourceRef } from './source-ref.ts';
import { addDays, parseDateCell, startOfDayUtc, wallTimeToUtc } from './time.ts';
import type { ImportIssue, ImportPreview, NormalizedEvent } from './types.ts';
import { ManualEventInput } from './types.ts';
import { normalizeWord } from './vocabulary.ts';

function hm(s: string): { hour: number; minute: number } | null {
  const [h, m] = s.split(':').map(Number);
  if (h === undefined || m === undefined || h > 23 || m > 59) return null;
  return { hour: h, minute: m };
}

/** `row` in issues is the 1-based index of the input array. */
export function normalizeManualEvents(inputs: readonly unknown[], timezone: string): ImportPreview {
  const items: ImportPreview['items'] = [];
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const seen = new Set<string>();

  inputs.forEach((raw, i) => {
    const row = i + 1;
    const parsed = ManualEventInput.safeParse(raw);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path.join('.');
      errors.push({ row, code: 'invalid_row', ...(field ? { field } : {}) });
      return;
    }
    const input = parsed.data;
    const date = parseDateCell(input.date);
    if (!date) {
      errors.push({ row, code: 'invalid_date', field: 'date' });
      return;
    }
    const time = input.time === undefined ? null : hm(input.time);
    if (input.time !== undefined && !time) {
      errors.push({ row, code: 'invalid_time', field: 'time' });
      return;
    }
    const endDate = input.endDate === undefined ? null : parseDateCell(input.endDate);
    if (input.endDate !== undefined && !endDate) {
      errors.push({ row, code: 'invalid_date', field: 'endDate' });
      return;
    }
    const endTime = input.endTime === undefined ? null : hm(input.endTime);
    if (input.endTime !== undefined && (!endTime || !time)) {
      errors.push({ row, code: 'invalid_time', field: 'endTime' });
      return;
    }

    const startsAt = time
      ? wallTimeToUtc({ ...date, ...time, second: 0 }, timezone)
      : startOfDayUtc(date, timezone);
    let endsAt: Date | undefined;
    if (time && endTime) {
      endsAt = wallTimeToUtc({ ...(endDate ?? date), ...endTime, second: 0 }, timezone);
    } else if (!time && endDate) {
      endsAt = startOfDayUtc(addDays(endDate, 1), timezone); // exclusive end, like iCal
    }
    if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
      errors.push({ row, code: 'invalid_date', field: 'endDate' });
      return;
    }

    const sourceRef = input.clientRef
      ? `manual:${input.clientRef}`
      : hashSourceRef('manual', [
          input.date,
          input.time ?? '',
          input.type,
          normalizeWord(input.title),
        ]);
    if (seen.has(sourceRef)) {
      warnings.push({ row, code: 'duplicate' });
      return;
    }
    seen.add(sourceRef);

    const event: NormalizedEvent = {
      sourceRef,
      type: input.type,
      title: input.title,
      startsAt,
      allDay: !time,
      ...(endsAt ? { endsAt } : {}),
      ...(input.subjectCode ? { subjectCode: input.subjectCode } : {}),
      ...(input.description ? { description: input.description } : {}),
      ...(input.topics && input.topics.length > 0 ? { topics: input.topics } : {}),
      ...(input.studentNames && input.studentNames.length > 0
        ? { studentNames: input.studentNames }
        : {}),
    };
    items.push({ row, event });
  });

  return { items, errors, warnings };
}
