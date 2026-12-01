// Worker deps for job tests: real DB, fake push, fake iCal fetcher, recording queue.
import { CalendarSourceError, createCalendarProviders, type IcalFetcher } from '@tutoria/calendar';
import type { WorkerDeps } from '../jobs/deps.ts';
import { InMemoryJobQueue } from '../lib/jobs.ts';
import { FakePushSender } from '../lib/push.ts';
import type { EventSubjectClassifier } from '../modules/calendar/classifier.ts';
import type { Harness } from './harness.ts';

/** iCal feeds by URL; `fail` makes every fetch throw the given error. */
export class FakeIcalFetcher implements IcalFetcher {
  readonly feeds = new Map<string, string>();
  readonly fetched: string[] = [];
  fail: Error | null = null;

  fetchText(url: URL): Promise<string> {
    this.fetched.push(url.toString());
    if (this.fail) return Promise.reject(this.fail);
    const text = this.feeds.get(url.toString());
    return text === undefined
      ? Promise.reject(new CalendarSourceError('fetch_failed', 404))
      : Promise.resolve(text);
  }
}

export interface TestWorker {
  deps: WorkerDeps;
  jobs: InMemoryJobQueue;
  push: FakePushSender;
  fetcher: FakeIcalFetcher;
}

export function createTestWorker(
  h: Harness,
  options: { classifier?: EventSubjectClassifier | null } = {},
): TestWorker {
  const jobs = new InMemoryJobQueue();
  const push = new FakePushSender();
  const fetcher = new FakeIcalFetcher();
  const now = (): Date => new Date(h.clock.now);
  return {
    jobs,
    push,
    fetcher,
    deps: {
      db: h.db,
      logger: h.api.logger,
      now,
      jobs,
      push,
      secrets: h.api.secrets,
      calendar: createCalendarProviders({ fetcher, now }),
      classifier: options.classifier ?? null,
    },
  };
}
