import { describe, expect, it } from 'vitest';

import { localDateOf } from './local-time.ts';
import {
  DEFAULT_PLANNER_CONFIG,
  allowedWindows,
  canTransitionTask,
  generatePlan,
  isSlotAllowed,
  moveTask,
  objectivePriority,
} from './planner.ts';
import type { AvailabilitySlot, PlanInput, PlannedTask, PlannerObjective } from './planner.ts';

const TZ = 'America/Costa_Rica'; // UTC-6
const WEEK = '2026-12-07'; // Monday
const weekdays: AvailabilitySlot[] = [1, 2, 3, 4, 5].map((weekday) => ({
  weekday,
  startTime: '15:00',
  endTime: '18:00',
}));
const saturday: AvailabilitySlot = { weekday: 6, startTime: '09:00:00', endTime: '10:00:00' };

const obj = (
  id: string,
  topicId: string,
  over: Partial<PlannerObjective> = {},
): PlannerObjective => ({
  objectiveId: id,
  topicId,
  score: 30,
  status: 'in_progress',
  nextReviewAt: null,
  ...over,
});

const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  level: 'primary',
  timezone: TZ,
  weekStart: WEEK,
  now: '2026-12-06T12:00:00.000Z',
  availability: [...weekdays, saturday],
  quietHours: { start: '20:00', end: '06:30' },
  exams: [],
  objectives: [obj('o1', 'tA'), obj('o2', 'tB', { score: 70 })],
  ...over,
});

const localDay = (t: PlannedTask): string => localDateOf(t.scheduledFor, TZ);
const ctx = {
  timezone: TZ,
  availability: [...weekdays, saturday],
  quietHours: { start: '20:00', end: '06:30' },
};

describe('BE-PLN-01 generatePlan', () => {
  it('BE-PLN-01 is pure and deterministic', () => {
    const i = input({
      exams: [{ eventId: 'e1', startsAt: '2026-12-11T20:00:00.000Z', topicIds: ['tA'] }],
    });
    const snapshot = structuredClone(i);
    expect(generatePlan(i)).toEqual(generatePlan(i));
    expect(i).toEqual(snapshot);
  });

  it('BE-PLN-01 converts local slots to UTC with the family timezone', () => {
    const { tasks } = generatePlan(input());
    expect(tasks[0]?.scheduledFor).toBe('2026-12-07T21:00:00.000Z'); // 15:00 in Costa Rica
  });

  it('BE-PLN-01 tasks are sorted by time and never scheduled before now', () => {
    const now = '2026-12-09T22:07:00.000Z'; // Wednesday 16:07 local
    const { tasks } = generatePlan(input({ now }));
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((t) => Date.parse(t.scheduledFor) >= Date.parse(now))).toBe(true);
    expect(tasks[0]?.scheduledFor).toBe('2026-12-09T22:10:00.000Z');
    expect([...tasks].sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))).toEqual(tasks);
  });

  it('BE-PLN-01 no tasks when the week is already over or there is no availability', () => {
    expect(generatePlan(input({ now: '2026-12-20T00:00:00.000Z' })).tasks).toEqual([]);
    expect(generatePlan(input({ availability: [] })).tasks).toEqual([]);
  });

  it('BE-PLN-01 picks the task kind from mastery status and due reviews', () => {
    const objectives = [
      obj('new', 'tA', { status: 'not_seen', score: 0 }),
      obj('weak', 'tA', { status: 'needs_reinforcement', score: 20 }),
      obj('prog', 'tA', { status: 'in_progress', score: 50 }),
      obj('due', 'tA', { status: 'mastered', score: 90, nextReviewAt: '2026-12-07T00:00:00.000Z' }),
      obj('done', 'tA', { status: 'mastered', score: 95 }),
    ];
    const { tasks } = generatePlan(input({ objectives }), {
      ...DEFAULT_PLANNER_CONFIG,
      maxTasksPerDay: 5,
    });
    const kinds = new Map(tasks.map((t) => [t.objectiveId, t.kind]));
    expect(kinds.get('new')).toBe('lesson');
    expect(kinds.get('weak')).toBe('lesson');
    expect(kinds.get('prog')).toBe('practice');
    expect(kinds.get('due')).toBe('review');
    expect(kinds.has('done')).toBe(false);
    // A review is scheduled once per week
    expect(tasks.filter((t) => t.kind === 'review')).toHaveLength(1);
  });

  it('BE-PLN-01 respects maxTasksPerDay for regular tasks and spreads objectives', () => {
    const objectives = ['a', 'b', 'c', 'd'].map((id) => obj(id, 'tA'));
    const { tasks } = generatePlan(input({ objectives }));
    const perDay = new Map<string, number>();
    for (const t of tasks) perDay.set(localDay(t), (perDay.get(localDay(t)) ?? 0) + 1);
    expect([...perDay.values()].every((n) => n <= DEFAULT_PLANNER_CONFIG.maxTasksPerDay)).toBe(
      true,
    );
    const monday = tasks.filter((t) => localDay(t) === '2026-12-07').map((t) => t.objectiveId);
    const tuesday = tasks.filter((t) => localDay(t) === '2026-12-08').map((t) => t.objectiveId);
    expect(monday).toEqual(['a', 'b']);
    expect(tuesday).toEqual(['c', 'd']); // repeat penalty rotates objectives
  });
});

describe('BE-PLN-02 priority', () => {
  it('BE-PLN-02 priority = urgency × (100 − mastery)/100 + review bonus; urgency = 1/max(1, days)', () => {
    expect(objectivePriority({ score: 40, daysToExam: 3, reviewDue: false })).toBeCloseTo(0.2);
    expect(objectivePriority({ score: 40, daysToExam: 0, reviewDue: false })).toBeCloseTo(0.6);
    expect(objectivePriority({ score: 0, daysToExam: null, reviewDue: false })).toBeCloseTo(0.05);
    expect(objectivePriority({ score: 100, daysToExam: null, reviewDue: true })).toBeCloseTo(
      DEFAULT_PLANNER_CONFIG.reviewDueBonus,
    );
  });

  it('BE-PLN-02 objectives with a near exam come first', () => {
    // Exam in 11 days: 1/11 × 0.6 = 0.055 beats the no-exam 0.05 × 0.6 = 0.03.
    const exams = [{ eventId: 'e1', startsAt: '2026-12-18T20:00:00.000Z', topicIds: ['tB'] }];
    const objectives = [obj('o1', 'tA', { score: 40 }), obj('o2', 'tB', { score: 40 })];
    const { tasks } = generatePlan(input({ exams, objectives }));
    expect(tasks[0]?.objectiveId).toBe('o2');
  });
});

describe('BE-PLN-03 exams in 7 days (scope AC)', () => {
  const friday = { eventId: 'e1', startsAt: '2026-12-11T20:00:00.000Z', topicIds: ['tA'] }; // Fri 14:00 local

  it('BE-PLN-03 every available day until the exam has a task on its topics', () => {
    const { tasks, warnings } = generatePlan(input({ exams: [friday] }));
    for (const day of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']) {
      expect(tasks.some((t) => localDay(t) === day && t.topicId === 'tA')).toBe(true);
    }
    expect(warnings).toEqual([]);
  });

  it('BE-PLN-03 a mock_exam is placed 2 days before the exam', () => {
    const { tasks } = generatePlan(input({ exams: [friday] }));
    const mocks = tasks.filter((t) => t.kind === 'mock_exam');
    expect(mocks).toEqual([
      {
        kind: 'mock_exam',
        topicId: 'tA',
        objectiveId: null,
        eventId: 'e1',
        scheduledFor: '2026-12-09T21:00:00.000Z',
        durationMinutes: 15,
      },
    ]);
  });

  it('BE-PLN-03 falls back to 1 day before when 2 days before is not available', () => {
    const availability = weekdays.filter((a) => a.weekday !== 3);
    const { tasks } = generatePlan(input({ exams: [friday], availability }));
    expect(tasks.filter((t) => t.kind === 'mock_exam').map(localDay)).toEqual(['2026-12-10']);
  });

  it('BE-PLN-03 a mock exam for a multi-topic exam has no single topic', () => {
    const exam = { ...friday, topicIds: ['tA', 'tB'] };
    const { tasks } = generatePlan(input({ exams: [exam] }));
    expect(tasks.find((t) => t.kind === 'mock_exam')).toMatchObject({
      topicId: null,
      eventId: 'e1',
    });
  });

  it('BE-PLN-03 an exam next Monday gets a Saturday mock exam and daily tasks this week', () => {
    const monday = { eventId: 'e2', startsAt: '2026-12-14T14:00:00.000Z', topicIds: ['tB'] };
    const { tasks } = generatePlan(input({ exams: [monday] }));
    expect(tasks.find((t) => t.kind === 'mock_exam')).toMatchObject({ eventId: 'e2' });
    expect(localDay(tasks.find((t) => t.kind === 'mock_exam')!)).toBe('2026-12-12');
    for (const day of [
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ]) {
      expect(tasks.some((t) => localDay(t) === day && t.topicId === 'tB')).toBe(true);
    }
  });

  it('BE-PLN-03 exam tasks are added even beyond maxTasksPerDay', () => {
    const exams = [
      friday,
      { eventId: 'e2', startsAt: '2026-12-11T21:00:00.000Z', topicIds: ['tB'] },
      { eventId: 'e3', startsAt: '2026-12-11T22:00:00.000Z', topicIds: ['tC'] },
    ];
    const objectives = [obj('o1', 'tA'), obj('o2', 'tB'), obj('o3', 'tC')];
    const { tasks } = generatePlan(input({ exams, objectives }));
    const monday = tasks.filter((t) => localDay(t) === '2026-12-07');
    expect(new Set(monday.map((t) => t.topicId))).toEqual(new Set(['tA', 'tB', 'tC']));
  });

  it('BE-PLN-03 exams sharing topics are covered by one task', () => {
    const exams = [
      friday,
      { eventId: 'e2', startsAt: '2026-12-11T21:00:00.000Z', topicIds: ['tA'] },
    ];
    const { tasks } = generatePlan(input({ exams, objectives: [obj('o1', 'tA')] }));
    expect(tasks.filter((t) => localDay(t) === '2026-12-07')).toHaveLength(1);
  });

  it('BE-PLN-03 mastered exam objectives still get practice before the exam', () => {
    const objectives = [obj('o1', 'tA', { status: 'mastered', score: 95 })];
    const { tasks } = generatePlan(input({ exams: [friday], objectives }));
    expect(tasks.find((t) => localDay(t) === '2026-12-07')).toMatchObject({
      kind: 'practice',
      objectiveId: 'o1',
      eventId: 'e1',
    });
  });

  it('BE-PLN-03 exam topics without objectives get topic-level practice', () => {
    const { tasks } = generatePlan(input({ exams: [{ ...friday, topicIds: ['tZ'] }] }));
    expect(tasks.find((t) => localDay(t) === '2026-12-07' && t.topicId === 'tZ')).toMatchObject({
      kind: 'practice',
      objectiveId: null,
      eventId: 'e1',
    });
  });

  it('BE-PLN-03 warns when an available day cannot fit a task before the exam', () => {
    const tiny = [{ weekday: 1, startTime: '15:00', endTime: '15:10' }];
    const { warnings } = generatePlan(input({ exams: [friday], availability: tiny }));
    expect(warnings).toContainEqual({
      code: 'NO_SLOT_BEFORE_EXAM',
      eventId: 'e1',
      date: '2026-12-07',
    });
    expect(warnings).toContainEqual({ code: 'NO_SLOT_FOR_MOCK_EXAM', eventId: 'e1' });
  });

  it('BE-PLN-03 an exam with no topics only gets a mock exam', () => {
    const { tasks, warnings } = generatePlan(
      input({ exams: [{ ...friday, topicIds: [] }], objectives: [] }),
    );
    expect(tasks.map((t) => t.kind)).toEqual(['mock_exam']);
    expect(warnings.filter((w) => w.code === 'NO_SLOT_BEFORE_EXAM')).toHaveLength(4);
  });

  it('BE-PLN-03 exams outside the 21-day horizon or in the past are ignored', () => {
    const far = { eventId: 'far', startsAt: '2027-01-15T20:00:00.000Z', topicIds: ['tA'] };
    const past = { eventId: 'past', startsAt: '2026-12-01T20:00:00.000Z', topicIds: ['tA'] };
    const { tasks, warnings } = generatePlan(input({ exams: [far, past] }));
    expect(tasks.some((t) => t.eventId !== null)).toBe(false);
    expect(warnings).toEqual([]);
  });
});

describe('BE-PLN-04 slots and durations', () => {
  it('BE-PLN-04 lessons last 15/25/30 minutes by level; reviews 10', () => {
    const objectives = [obj('o1', 'tA', { status: 'not_seen', score: 0 })];
    for (const [level, minutes] of [
      ['primary', 15],
      ['secondary', 25],
      ['advanced', 30],
    ] as const) {
      expect(generatePlan(input({ level, objectives })).tasks[0]?.durationMinutes).toBe(minutes);
    }
    const review = [obj('o1', 'tA', { nextReviewAt: '2026-12-01T00:00:00.000Z' })];
    expect(generatePlan(input({ objectives: review })).tasks[0]).toMatchObject({
      kind: 'review',
      durationMinutes: 10,
    });
  });

  it('BE-PLN-04 the student preference overrides the lesson length', () => {
    const { tasks } = generatePlan(input({ preferences: { sessionMinutes: 20 } }));
    expect(tasks[0]?.durationMinutes).toBe(20);
  });

  it('BE-PLN-04 tasks never fall outside availability or inside quiet hours', () => {
    const availability = [
      { weekday: 1, startTime: '19:30', endTime: '21:00' }, // overlaps quiet hours from 20:00
      { weekday: 2, startTime: '05:00', endTime: '07:00' }, // overlaps quiet hours until 06:30
    ];
    const objectives = ['a', 'b', 'c'].map((id) => obj(id, 'tA'));
    const { tasks } = generatePlan(input({ availability, objectives }));
    expect(tasks.length).toBeGreaterThan(0);
    for (const t of tasks) {
      expect(
        isSlotAllowed({
          ...ctx,
          availability,
          start: t.scheduledFor,
          durationMinutes: t.durationMinutes,
        }),
      ).toBe(true);
    }
    // Monday 19:30-20:00 fits two 15-minute tasks; Tuesday 06:30-07:00 fits two.
    expect(tasks.map((t) => t.scheduledFor)).toEqual([
      '2026-12-08T01:30:00.000Z',
      '2026-12-08T01:45:00.000Z',
      '2026-12-08T12:30:00.000Z',
      '2026-12-08T12:45:00.000Z',
    ]);
  });

  it('BE-PLN-04 allowedWindows subtracts quiet hours (wrapping or not)', () => {
    const av = [{ weekday: 1, startTime: '05:00', endTime: '23:00' }];
    expect(allowedWindows(1, av, { start: '20:00', end: '06:30' })).toEqual([[390, 1200]]);
    expect(allowedWindows(1, av, { start: '12:00', end: '13:00' })).toEqual([
      [300, 720],
      [780, 1380],
    ]);
    expect(allowedWindows(1, av, { start: '00:00', end: '00:00' })).toEqual([[300, 1380]]);
    expect(
      allowedWindows(1, [{ weekday: 1, startTime: '21:00', endTime: '22:00' }], {
        start: '20:00',
        end: '06:30',
      }),
    ).toEqual([]);
    expect(allowedWindows(2, av, { start: '20:00', end: '06:30' })).toEqual([]);
    expect(
      allowedWindows(1, [{ weekday: 1, startTime: '10:00', endTime: '10:00' }], {
        start: '20:00',
        end: '06:30',
      }),
    ).toEqual([]);
  });
});

describe('BE-PLN-06 task changes (pure parts)', () => {
  const task = {
    status: 'pending' as const,
    scheduledFor: '2026-12-07T21:00:00.000Z',
    durationMinutes: 15,
    id: 't1',
  };

  it('BE-PLN-06 only pending tasks can change status', () => {
    expect(canTransitionTask('pending', 'done')).toBe(true);
    expect(canTransitionTask('pending', 'skipped')).toBe(true);
    expect(canTransitionTask('pending', 'moved')).toBe(true);
    expect(canTransitionTask('pending', 'pending')).toBe(false);
    expect(canTransitionTask('done', 'pending')).toBe(false);
    expect(canTransitionTask('moved', 'skipped')).toBe(false);
  });

  it('BE-PLN-06 moving keeps the task in a new pending slot and marks the old one moved', () => {
    const r = moveTask(task, '2026-12-08T22:00:00.000Z', ctx);
    expect(r).toEqual({
      ok: true,
      old: { ...task, status: 'moved' },
      replacement: { ...task, status: 'pending', scheduledFor: '2026-12-08T22:00:00.000Z' },
    });
  });

  it('BE-PLN-06 a move outside availability or quiet hours is rejected', () => {
    expect(moveTask(task, '2026-12-08T02:30:00.000Z', ctx)).toEqual({
      ok: false,
      reason: 'SLOT_NOT_ALLOWED',
    });
    // ends after the window (17:50 + 15 min > 18:00)
    expect(moveTask(task, '2026-12-07T23:50:00.000Z', ctx)).toEqual({
      ok: false,
      reason: 'SLOT_NOT_ALLOWED',
    });
    expect(moveTask({ ...task, status: 'done' }, '2026-12-08T22:00:00.000Z', ctx)).toEqual({
      ok: false,
      reason: 'NOT_PENDING',
    });
  });
});
