// Study planner (specs/backend.md §9, BE-PLN-01..04 and the pure parts of BE-PLN-06).
// Pure: the plan.generate job loads inputs, calls `generatePlan` and persists study_tasks.
// Day-based logic runs in the family timezone (BE-X-09); output instants are ISO-8601 UTC.
import type { MasteryStatus, SchoolLevel, TaskKind, TaskStatus } from './enums.ts';
import {
  addLocalDays,
  daysBetweenLocalDates,
  localDateOf,
  parseTimeOfDay,
  weekdayOfLocalDate,
  zonedToUtc,
} from './local-time.ts';

/** study_availability row. weekday 0 = Sunday; times 'HH:mm[:ss]' local. */
export interface AvailabilitySlot {
  weekday: number;
  startTime: string;
  endTime: string;
}

/** families.quiet_hours_start / quiet_hours_end ('HH:mm[:ss]' local). May wrap midnight. */
export interface QuietHours {
  start: string;
  end: string;
}

/** A school_events row of type 'exam' with its school_event_topics. */
export interface PlannerExam {
  eventId: string;
  /** ISO-8601 UTC. */
  startsAt: string;
  topicIds: readonly string[];
}

/** One learning objective with the student's mastery. */
export interface PlannerObjective {
  objectiveId: string;
  topicId: string;
  /** mastery.score 0..100 (0 when not seen). */
  score: number;
  status: MasteryStatus;
  /** mastery.next_review_at, ISO-8601 UTC. */
  nextReviewAt: string | null;
}

/** students.preferences subset used by the planner. */
export interface PlannerPreferences {
  /** Overrides the lesson length by level. */
  sessionMinutes?: number;
}

export interface PlanInput {
  level: SchoolLevel;
  /** families.timezone */
  timezone: string;
  /** Monday of the planned week, local date 'yyyy-MM-dd' (study_plans.week_start). */
  weekStart: string;
  /** ISO-8601 UTC. No task is scheduled before this instant. */
  now: string;
  availability: readonly AvailabilitySlot[];
  quietHours: QuietHours;
  /** Exams in the next 21 days. */
  exams: readonly PlannerExam[];
  objectives: readonly PlannerObjective[];
  preferences?: PlannerPreferences;
}

export interface PlannerConfig {
  /** BE-PLN-04 lesson length by level (app_settings.tutor.sessionMinutes). */
  lessonMinutes: Readonly<Record<SchoolLevel, number>>;
  /** BE-PLN-04 */
  reviewMinutes: number;
  /** BE-PLN-02 urgency for objectives without an exam. */
  noExamUrgency: number;
  /** BE-PLN-02 review_due_bonus. */
  reviewDueBonus: number;
  /** Planner horizon for exams (BE-PLN-01: next 21 days). */
  examHorizonDays: number;
  /** BE-PLN-03 window: exams this close need daily tasks and a mock exam. */
  examFocusDays: number;
  /** Tasks per day at most. */
  maxTasksPerDay: number;
  /** Priority multiplier each time an objective was already scheduled this week. */
  repeatPenalty: number;
}

export const DEFAULT_PLANNER_CONFIG: PlannerConfig = {
  lessonMinutes: { primary: 15, secondary: 25, advanced: 30 },
  reviewMinutes: 10,
  noExamUrgency: 0.05,
  reviewDueBonus: 0.5,
  examHorizonDays: 21,
  examFocusDays: 7,
  maxTasksPerDay: 2,
  repeatPenalty: 0.5,
};

/** A study_tasks row to insert (minus ids and plan_id). */
export interface PlannedTask {
  kind: TaskKind;
  topicId: string | null;
  objectiveId: string | null;
  eventId: string | null;
  /** ISO-8601 UTC. */
  scheduledFor: string;
  durationMinutes: number;
}

export type PlanWarning =
  | { code: 'NO_SLOT_BEFORE_EXAM'; eventId: string; date: string }
  | { code: 'NO_SLOT_FOR_MOCK_EXAM'; eventId: string };

export interface PlanOutput {
  tasks: PlannedTask[];
  warnings: PlanWarning[];
}

type Window = [start: number, end: number];

/** Minutes-of-day intervals where a task may run on a weekday: availability minus quiet hours. */
export const allowedWindows = (
  weekday: number,
  availability: readonly AvailabilitySlot[],
  quiet: QuietHours,
): Window[] => {
  const qs = parseTimeOfDay(quiet.start);
  const qe = parseTimeOfDay(quiet.end);
  const forbidden: Window[] =
    qs > qe
      ? [
          [qs, 1440],
          [0, qe],
        ]
      : qs < qe
        ? [[qs, qe]]
        : [];
  let windows: Window[] = availability
    .filter((a) => a.weekday === weekday)
    .map((a): Window => [parseTimeOfDay(a.startTime), parseTimeOfDay(a.endTime)])
    .filter(([s, e]) => e > s);
  for (const [fs, fe] of forbidden) {
    windows = windows.flatMap(([s, e]): Window[] => {
      if (fe <= s || fs >= e) return [[s, e]];
      const parts: Window[] = [];
      if (fs > s) parts.push([s, fs]);
      if (fe < e) parts.push([fe, e]);
      return parts;
    });
  }
  return windows.sort((a, b) => a[0] - b[0]);
};

/** BE-PLN-02: priority = urgency × (100 − mastery)/100 + review_due_bonus. */
export const objectivePriority = (input: {
  score: number;
  /** Days from the planned day to the nearest exam covering the objective; null = no exam. */
  daysToExam: number | null;
  reviewDue: boolean;
  config?: PlannerConfig;
}): number => {
  const c = input.config ?? DEFAULT_PLANNER_CONFIG;
  const urgency = input.daysToExam === null ? c.noExamUrgency : 1 / Math.max(1, input.daysToExam);
  return (urgency * (100 - input.score)) / 100 + (input.reviewDue ? c.reviewDueBonus : 0);
};

interface ExamInfo extends PlannerExam {
  localDate: string;
}

interface DayCursor {
  date: string;
  windows: Window[];
  taskCount: number;
  /** Objectives scheduled on this day. */
  scheduled: Set<string>;
  /** Topics with a task on this day. */
  topics: Set<string>;
}

/** Place a task at the earliest free minute that fits; mutates the day's windows. */
const place = (day: DayCursor, minutes: number): number | null => {
  for (const w of day.windows) {
    if (w[1] - w[0] >= minutes) {
      const start = w[0];
      w[0] += minutes;
      return start;
    }
  }
  return null;
};

/**
 * BE-PLN-01: generate the week's tasks. Deterministic for the same input.
 * - BE-PLN-02 priority per objective (computed per day, so urgency grows as an exam nears).
 * - BE-PLN-03 each available day before an exam ≤ 7 days away gets a task on its topics, and
 *   a `mock_exam` task is placed 2 (else 1) days before it.
 * - BE-PLN-04 tasks only inside availability minus quiet hours, and never before `now`.
 */
export const generatePlan = (
  input: PlanInput,
  config: PlannerConfig = DEFAULT_PLANNER_CONFIG,
): PlanOutput => {
  const tz = input.timezone;
  const lessonMinutes = input.preferences?.sessionMinutes ?? config.lessonMinutes[input.level];
  const today = localDateOf(input.now, tz);
  const nowMs = Date.parse(input.now);

  const exams: ExamInfo[] = input.exams
    .map((e) => ({ ...e, localDate: localDateOf(e.startsAt, tz) }))
    .filter((e) => {
      const d = daysBetweenLocalDates(input.weekStart, e.localDate);
      return d >= 0 && d <= config.examHorizonDays;
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.eventId.localeCompare(b.eventId));

  const timesScheduled = new Map<string, number>();
  const reviewed = new Set<string>();
  const mockPlaced = new Set<string>();
  const tasks: PlannedTask[] = [];
  const warnings: PlanWarning[] = [];

  const daysToExamFor = (topicId: string, date: string): number | null => {
    let best: number | null = null;
    for (const e of exams) {
      if (!e.topicIds.includes(topicId)) continue;
      const d = daysBetweenLocalDates(date, e.localDate);
      if (d >= 1 && (best === null || d < best)) best = d;
    }
    return best;
  };

  const reviewDue = (o: PlannerObjective, date: string): boolean =>
    o.status !== 'not_seen' &&
    !reviewed.has(o.objectiveId) &&
    o.nextReviewAt !== null &&
    localDateOf(o.nextReviewAt, tz) <= date;

  const kindFor = (o: PlannerObjective, date: string): TaskKind | null => {
    if (reviewDue(o, date)) return 'review';
    if (o.status === 'not_seen' || o.status === 'needs_reinforcement') return 'lesson';
    if (o.status === 'in_progress') return 'practice';
    return null; // mastered with no review due
  };

  const rank = (candidates: readonly PlannerObjective[], day: DayCursor) =>
    candidates
      .filter((o) => !day.scheduled.has(o.objectiveId) && kindFor(o, day.date) !== null)
      .map((o) => ({
        o,
        priority:
          objectivePriority({
            score: o.score,
            daysToExam: daysToExamFor(o.topicId, day.date),
            reviewDue: reviewDue(o, day.date),
            config,
          }) *
          config.repeatPenalty ** (timesScheduled.get(o.objectiveId) ?? 0),
      }))
      .sort((a, b) => b.priority - a.priority || a.o.objectiveId.localeCompare(b.o.objectiveId));

  const push = (
    day: DayCursor,
    kind: TaskKind,
    minutes: number,
    ids: { topicId: string | null; objectiveId: string | null; eventId: string | null },
  ): boolean => {
    const start = place(day, minutes);
    if (start === null) return false;
    tasks.push({
      kind,
      ...ids,
      scheduledFor: zonedToUtc(day.date, start, tz).toISOString(),
      durationMinutes: minutes,
    });
    day.taskCount += 1;
    if (ids.topicId !== null) day.topics.add(ids.topicId);
    return true;
  };

  const scheduleObjective = (
    day: DayCursor,
    o: PlannerObjective,
    eventId: string | null,
    forcedKind?: TaskKind,
  ): boolean => {
    const kind = forcedKind ?? kindFor(o, day.date);
    /* v8 ignore next -- callers only pass ranked (schedulable) objectives */
    if (kind === null) return false;
    const minutes = kind === 'review' ? config.reviewMinutes : lessonMinutes;
    if (!push(day, kind, minutes, { topicId: o.topicId, objectiveId: o.objectiveId, eventId })) {
      return false;
    }
    day.scheduled.add(o.objectiveId);
    timesScheduled.set(o.objectiveId, (timesScheduled.get(o.objectiveId) ?? 0) + 1);
    if (kind === 'review') reviewed.add(o.objectiveId);
    return true;
  };

  for (let i = 0; i < 7; i++) {
    const date = addLocalDays(input.weekStart, i);
    if (date < today) continue;
    const windows = allowedWindows(weekdayOfLocalDate(date), input.availability, input.quietHours)
      .map(([s, e]): Window => {
        if (date !== today) return [s, e];
        // Skip minutes already in the past today.
        let first = s;
        while (first < e && zonedToUtc(date, first, tz).getTime() < nowMs) first += 5;
        return [first, e];
      })
      .filter(([s, e]) => e > s);
    if (windows.length === 0) continue; // not an available day
    const day: DayCursor = { date, windows, taskCount: 0, scheduled: new Set(), topics: new Set() };

    // BE-PLN-03: exams within the focus window, nearest first. Not limited by maxTasksPerDay.
    for (const exam of exams) {
      const daysTo = daysBetweenLocalDates(date, exam.localDate);
      if (daysTo < 1 || daysTo > config.examFocusDays) continue;
      if (daysTo <= 2 && !mockPlaced.has(exam.eventId)) {
        const topicId = exam.topicIds.length === 1 ? (exam.topicIds[0] ?? null) : null;
        if (
          push(day, 'mock_exam', lessonMinutes, {
            topicId,
            objectiveId: null,
            eventId: exam.eventId,
          })
        ) {
          mockPlaced.add(exam.eventId);
          for (const t of exam.topicIds) day.topics.add(t);
        }
      }
      if (exam.topicIds.some((t) => day.topics.has(t))) continue;
      const examObjectives = input.objectives.filter((o) => exam.topicIds.includes(o.topicId));
      const best = rank(examObjectives, day)[0];
      const weakest = [...examObjectives].sort(
        (a, b) => a.score - b.score || a.objectiveId.localeCompare(b.objectiveId),
      )[0];
      const covered = best
        ? scheduleObjective(day, best.o, exam.eventId)
        : weakest
          ? // Every exam objective is mastered with no review due: still practice before the exam.
            scheduleObjective(day, weakest, exam.eventId, 'practice')
          : exam.topicIds[0] !== undefined &&
            // Exam topics without objectives yet: practice on the topic.
            push(day, 'practice', lessonMinutes, {
              topicId: exam.topicIds[0],
              objectiveId: null,
              eventId: exam.eventId,
            });
      if (!covered) warnings.push({ code: 'NO_SLOT_BEFORE_EXAM', eventId: exam.eventId, date });
    }

    // Fill the rest of the day by priority.
    for (const { o } of rank(input.objectives, day)) {
      if (day.taskCount >= config.maxTasksPerDay) break;
      scheduleObjective(day, o, null);
    }
  }

  // A mock exam is due 1-2 days before each exam whose eve falls inside the planned days.
  const lastDay = addLocalDays(input.weekStart, 6);
  const firstDay = today > input.weekStart ? today : input.weekStart;
  for (const exam of exams) {
    const eve2 = addLocalDays(exam.localDate, -2);
    const eve1 = addLocalDays(exam.localDate, -1);
    const inWeek = [eve2, eve1].some((d) => d >= firstDay && d <= lastDay);
    if (inWeek && !mockPlaced.has(exam.eventId)) {
      warnings.push({ code: 'NO_SLOT_FOR_MOCK_EXAM', eventId: exam.eventId });
    }
  }

  tasks.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  return { tasks, warnings };
};

export interface SlotCheckInput {
  /** ISO-8601 UTC. */
  start: string;
  durationMinutes: number;
  timezone: string;
  availability: readonly AvailabilitySlot[];
  quietHours: QuietHours;
}

/** BE-PLN-04 / BE-PLN-06: is [start, start + duration) inside availability and outside quiet hours? */
export const isSlotAllowed = (input: SlotCheckInput): boolean => {
  const date = localDateOf(input.start, input.timezone);
  const startMs = Date.parse(input.start);
  const windows = allowedWindows(weekdayOfLocalDate(date), input.availability, input.quietHours);
  return windows.some(([s, e]) => {
    const ws = zonedToUtc(date, s, input.timezone).getTime();
    const we = zonedToUtc(date, e, input.timezone).getTime();
    return startMs >= ws && startMs + input.durationMinutes * 60_000 <= we;
  });
};

/** BE-PLN-06: allowed study_tasks.status transitions (pending is the only non-final state). */
export const canTransitionTask = (from: TaskStatus, to: TaskStatus): boolean =>
  from === 'pending' && to !== 'pending';

export type MoveTaskResult<T> =
  | {
      ok: true;
      old: T & { status: 'moved' };
      replacement: T & { status: 'pending'; scheduledFor: string };
    }
  | { ok: false; reason: 'NOT_PENDING' | 'SLOT_NOT_ALLOWED' };

/** BE-PLN-06: moving keeps the task (new pending row) and marks the old slot `moved`. */
export const moveTask = <
  T extends { status: TaskStatus; scheduledFor: string; durationMinutes: number },
>(
  task: T,
  newStart: string,
  ctx: Omit<SlotCheckInput, 'start' | 'durationMinutes'>,
): MoveTaskResult<T> => {
  if (!canTransitionTask(task.status, 'moved')) return { ok: false, reason: 'NOT_PENDING' };
  if (!isSlotAllowed({ ...ctx, start: newStart, durationMinutes: task.durationMinutes })) {
    return { ok: false, reason: 'SLOT_NOT_ALLOWED' };
  }
  return {
    ok: true,
    old: { ...task, status: 'moved' },
    replacement: { ...task, status: 'pending', scheduledFor: new Date(newStart).toISOString() },
  };
};
