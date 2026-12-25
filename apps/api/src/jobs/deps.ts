// Dependencies shared by pg-boss job handlers (specs/backend.md §14). Handlers are plain async
// functions so tests call them directly (with fakes: push sender, iCal fetcher, classifier,
// in-memory queue); src/worker.ts wires them to pg-boss. All of them are subsets or extensions
// of the material job deps (./common.ts), so the worker builds every seam once.
import type { CalendarProvider, CalendarProviderKind } from '@tutoria/calendar';
import { z } from 'zod';
import type { PushSender } from '../lib/push.ts';
import type { SecretBox } from '../lib/secret-box.ts';
import type { EventSubjectClassifier } from '../modules/calendar/classifier.ts';
import type { JobDeps as MaterialJobDeps } from './common.ts';

/** The privacy jobs need no AI: the shared job deps without the AI clients and queue. */
export type JobDeps = Pick<MaterialJobDeps, 'db' | 'storage' | 'logger' | 'now'>;

/** Calendar, planner and notification jobs [BE-CAL-03, BE-PLN-05, BE-NOT-01..03]. */
export interface WorkerDeps extends Pick<MaterialJobDeps, 'db' | 'logger' | 'now' | 'jobs'> {
  secrets: SecretBox;
  push: PushSender;
  calendar: Record<CalendarProviderKind, CalendarProvider>;
  /** BE-CAL-03 AI subject detection; null = vocabulary only (undetected → `proposed`). */
  classifier: EventSubjectClassifier | null;
}

/** Payload of the data-request jobs (`export.student`, `delete.student`): ids only. */
export const DataRequestJob = z.object({ dataRequestId: z.guid(), familyId: z.guid() }).strict();
export type DataRequestJob = z.infer<typeof DataRequestJob>;

/** Payload of `delete.family`. */
export const FamilyJob = z.object({ familyId: z.guid() }).strict();
export type FamilyJob = z.infer<typeof FamilyJob>;
