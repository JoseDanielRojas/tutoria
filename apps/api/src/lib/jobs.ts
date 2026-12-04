// Job queue seam (pg-boss, specs/backend.md §14). The API only sends; src/worker.ts works.
// Payloads carry ids only (never content) and are validated with Zod by the handlers.
import type { PgBoss, Queue } from 'pg-boss';
import { z } from 'zod';

export const QUEUES = {
  /** BE-ING-02..04, BE-ING-07: per material, retry 3, timeout 120 s (§14). */
  materialExtract: 'material.extract',
  /** BE-ING-06: per confirmed material. */
  materialEmbed: 'material.embed',
  /** Re-enqueues materials whose job was never sent or must run again (every 5 min). */
  materialSweep: 'material.sweep',
  /** BE-AI-05: per ended session (singletonKey = session id). */
  sessionSummarize: 'session.summarize',
  /** BE-PRV-01: per data request (singletonKey = request id). */
  exportStudent: 'export.student',
  /** BE-PRV-02: per data request. */
  deleteStudent: 'delete.student',
  /** BE-PRV-03: per closed family past retention (singletonKey = family id). */
  deleteFamily: 'delete.family',
  /** DB-30: daily cron. */
  retentionPurge: 'retention.purge',
  /** BE-AI-04: hourly cron. */
  usageBudgetCheck: 'usage.budget_check',
  /** BE-CAL-03: sync one ical_url connection. */
  calendarSync: 'calendar.sync',
  /** BE-CAL-03: cron, enqueues `calendar.sync` for connections not synced for 6 h. */
  calendarSyncDue: 'calendar.sync.due',
  /** BE-PLN-05: (re)generate one student's week. */
  planGenerate: 'plan.generate',
  /** BE-PLN-05: cron, enqueues `plan.generate` for families at 02:00 local time. */
  planNightly: 'plan.nightly',
  /** BE-NOT-01: cron, creates daily_session / exam_upcoming rows at 03:00 local time. */
  notifySchedule: 'notify.schedule',
  /** BE-NOT-03: cron every minute, sends due notifications. */
  notifyDispatch: 'notify.dispatch',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Queue configuration, shared by the API (sender) and the worker. */
export const QUEUE_OPTIONS: Readonly<Record<QueueName, Omit<Queue, 'name'>>> = {
  // `stately`: at most one queued + one active job per singletonKey (the material id).
  'material.extract': {
    policy: 'stately',
    retryLimit: 3,
    retryDelay: 10,
    retryBackoff: true,
    expireInSeconds: 120,
  },
  'material.embed': {
    policy: 'stately',
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 600,
  },
  'material.sweep': { policy: 'singleton', retryLimit: 0, expireInSeconds: 120 },
  'session.summarize': {
    policy: 'stately',
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 300,
  },
  'export.student': {
    policy: 'stately',
    retryLimit: 3,
    retryDelay: 60,
    retryBackoff: true,
    expireInSeconds: 900,
  },
  'delete.student': {
    policy: 'stately',
    retryLimit: 5,
    retryDelay: 60,
    retryBackoff: true,
    expireInSeconds: 900,
  },
  'delete.family': {
    policy: 'stately',
    retryLimit: 5,
    retryDelay: 60,
    retryBackoff: true,
    expireInSeconds: 1800,
  },
  'retention.purge': { policy: 'singleton', retryLimit: 1, expireInSeconds: 1800 },
  'usage.budget_check': { policy: 'singleton', retryLimit: 1, expireInSeconds: 600 },
  // `short`: one queued job per singletonKey (connection / student); a running one may coexist.
  'calendar.sync': {
    policy: 'short',
    retryLimit: 3,
    retryDelay: 60,
    retryBackoff: true,
    expireInSeconds: 300,
  },
  // Crons: one queued + one active.
  'calendar.sync.due': { policy: 'stately', retryLimit: 0, expireInSeconds: 300 },
  'plan.generate': {
    policy: 'short',
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 300,
  },
  'plan.nightly': { policy: 'stately', retryLimit: 0, expireInSeconds: 600 },
  'notify.schedule': { policy: 'stately', retryLimit: 0, expireInSeconds: 600 },
  'notify.dispatch': { policy: 'stately', retryLimit: 0, expireInSeconds: 120 },
};

const Id = z.guid();
const LocalDate = z.iso.date();

/** `calendar.sync` payload [BE-CAL-03]. */
export const CalendarSyncJob = z.object({ familyId: Id, connectionId: Id }).strict();
export type CalendarSyncJob = z.infer<typeof CalendarSyncJob>;

export const PLAN_GENERATE_REASONS = [
  'nightly',
  'exam_event',
  'mastery_needs_reinforcement',
] as const;
/** `plan.generate` payload [BE-PLN-05]. */
export const PlanGenerateJob = z
  .object({
    familyId: Id,
    studentId: Id,
    /** Any date of the week (family timezone); default: the current week. */
    week: LocalDate.optional(),
    reason: z.enum(PLAN_GENERATE_REASONS),
  })
  .strict();
export type PlanGenerateJob = z.infer<typeof PlanGenerateJob>;

/** Cron jobs carry no data. */
export const EmptyJob = z.object({}).passthrough();

/** Payload every cron job is scheduled with: an empty object, never `null`. */
export const CRON_DATA: Readonly<Record<string, never>> = Object.freeze({});

/**
 * Schedules a cron job (§14) with `CRON_DATA`. pg-boss stores `data = null` when none is given,
 * and the worker's payload check (`z.object({})`) rejects null, so such a job would be dropped.
 */
export async function scheduleCron(
  boss: Pick<PgBoss, 'schedule'>,
  queue: QueueName,
  cron: string,
  options: { tz?: string } = {},
): Promise<void> {
  await boss.schedule(queue, cron, { ...CRON_DATA }, options);
}

export interface SendOptions {
  /**
   * Idempotency key (§14): the material id for material jobs, the session id for summaries, the
   * data request id for export/delete jobs.
   */
  singletonKey: string;
  /** Delay the job (pg-boss `startAfter`). */
  startAfter?: Date;
}

export interface JobQueue {
  send(
    queue: QueueName,
    data: Readonly<Record<string, unknown>>,
    options: SendOptions,
  ): Promise<void>;
}

/** Creates every queue (idempotent). Must run before `send` or `work`. */
export async function ensureQueues(boss: PgBoss): Promise<void> {
  for (const [name, options] of Object.entries(QUEUE_OPTIONS)) {
    if (!(await boss.getQueue(name))) await boss.createQueue(name, options);
  }
}

export function pgBossJobQueue(boss: PgBoss): JobQueue {
  return {
    async send(queue, data, options) {
      await boss.send(
        queue,
        { ...data },
        {
          singletonKey: options.singletonKey,
          ...(options.startAfter === undefined ? {} : { startAfter: options.startAfter }),
        },
      );
    },
  };
}

export interface SentJob {
  queue: QueueName;
  data: Record<string, unknown>;
  singletonKey: string;
  startAfter?: Date;
}

/** Records sends instead of sending them (tests). */
export class InMemoryJobQueue implements JobQueue {
  readonly sent: SentJob[] = [];
  failNext = false;

  send(
    queue: QueueName,
    data: Readonly<Record<string, unknown>>,
    options: SendOptions,
  ): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('queue unavailable'));
    }
    this.sent.push({ queue, data: { ...data }, ...options });
    return Promise.resolve();
  }

  /** Removes and returns the recorded jobs of `queue` (all queues when omitted). */
  take(queue?: QueueName): SentJob[] {
    const out = this.sent.filter((j) => queue === undefined || j.queue === queue);
    for (const j of out) this.sent.splice(this.sent.indexOf(j), 1);
    return out;
  }
}
