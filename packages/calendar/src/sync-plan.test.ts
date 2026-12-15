import { describe, expect, it } from 'vitest';
import { planSync } from './sync-plan.ts';
import type { NormalizedEvent } from './types.ts';

const ev = (sourceRef: string): NormalizedEvent => ({
  sourceRef,
  type: 'exam',
  title: 'Examen',
  startsAt: new Date('2027-03-10T13:30:00Z'),
  allDay: false,
});

describe('BE-CAL-02 planSync', () => {
  it('BE-CAL-02 upserts incoming events and cancels events removed at source', () => {
    const plan = planSync(
      [
        { sourceRef: 'a', status: 'confirmed', startsAt: new Date('2027-03-01T00:00:00Z') },
        { sourceRef: 'b', status: 'confirmed', startsAt: new Date('2027-03-02T00:00:00Z') },
        { sourceRef: 'c', status: 'cancelled', startsAt: new Date('2027-03-03T00:00:00Z') },
        { sourceRef: 'd', status: 'proposed', startsAt: new Date('2027-03-04T00:00:00Z') },
      ],
      [ev('a'), ev('c'), ev('new')],
    );
    expect(plan.upserts.map((e) => e.sourceRef)).toEqual(['a', 'c', 'new']);
    expect(plan.cancel).toEqual(['b', 'd']);
  });

  it('BE-CAL-02 does not cancel past events that only fell out of the expansion window', () => {
    const plan = planSync(
      [
        { sourceRef: 'old#1', status: 'confirmed', startsAt: new Date('2026-01-01T00:00:00Z') },
        { sourceRef: 'gone', status: 'confirmed', startsAt: new Date('2027-05-01T00:00:00Z') },
      ],
      [],
      { cancelFrom: new Date('2027-01-15T00:00:00Z') },
    );
    expect(plan.cancel).toEqual(['gone']);
  });
});
