// Dependencies shared by pg-boss job handlers (specs/backend.md §14). Handlers are plain async
// functions so tests call them directly; src/worker.ts wires them to pg-boss.
import { z } from 'zod';
import type { JobDeps as MaterialJobDeps } from './common.ts';

/** The privacy jobs need no AI: the shared job deps without the AI clients and queue. */
export type JobDeps = Pick<MaterialJobDeps, 'db' | 'storage' | 'logger' | 'now'>;

/** Payload of the data-request jobs (`export.student`, `delete.student`): ids only. */
export const DataRequestJob = z.object({ dataRequestId: z.guid(), familyId: z.guid() }).strict();
export type DataRequestJob = z.infer<typeof DataRequestJob>;

/** Payload of `delete.family`. */
export const FamilyJob = z.object({ familyId: z.guid() }).strict();
export type FamilyJob = z.infer<typeof FamilyJob>;
