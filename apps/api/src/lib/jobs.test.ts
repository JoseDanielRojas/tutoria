import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CRON_DATA, QUEUES, scheduleCron } from './jobs.ts';

describe('scheduleCron (BE-NOT-03 dispatcher, §14 cron jobs)', () => {
  it('BE-NOT-03: schedules with an empty object, never null, so the worker payload check accepts it', async () => {
    const calls: unknown[][] = [];
    const boss = {
      schedule: (...args: unknown[]) => {
        calls.push(args);
        return Promise.resolve();
      },
    };
    await scheduleCron(boss, QUEUES.notifyDispatch, '* * * * *');
    await scheduleCron(boss, QUEUES.retentionPurge, '30 3 * * *', {
      tz: 'America/Costa_Rica',
    });

    expect(calls).toEqual([
      [QUEUES.notifyDispatch, '* * * * *', {}, {}],
      [QUEUES.retentionPurge, '30 3 * * *', {}, { tz: 'America/Costa_Rica' }],
    ]);
    // The worker validates cron payloads with this schema (worker.ts `Empty`).
    const Empty = z.object({});
    expect(Empty.safeParse(calls[0]?.[2]).success).toBe(true);
    expect(Empty.safeParse(null).success).toBe(false);
  });

  it('CRON_DATA is frozen so no caller can add fields', () => {
    expect(Object.isFrozen(CRON_DATA)).toBe(true);
  });
});
