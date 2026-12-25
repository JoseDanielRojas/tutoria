// M8 study planner (specs/backend.md §4 Plan, §9 BE-PLN-01..06).
// Contract change: reviewed by both developers (CLAUDE.md).
import { z } from 'zod';
import { Id, IsoDate, IsoDateTime } from '../m1/common.ts';

/** Local time of day `HH:mm` (family timezone). */
export const LocalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm');
export type LocalTime = z.infer<typeof LocalTime>;

/** A weekly study slot (`study_availability`). weekday 0 = Sunday. Times local, `HH:mm`. */
export const AvailabilitySlot = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startTime: LocalTime,
    endTime: LocalTime,
  })
  .strict()
  .refine((s) => s.endTime > s.startTime, { message: 'endTime must be after startTime' });
export type AvailabilitySlot = z.infer<typeof AvailabilitySlot>;

/** `PUT /v1/students/:id/availability` (guardian): replaces every slot of the student. */
export const PutAvailabilityRequest = z
  .object({ slots: z.array(AvailabilitySlot).max(50) })
  .strict();
export type PutAvailabilityRequest = z.infer<typeof PutAvailabilityRequest>;

/** `GET|PUT /v1/students/:id/availability` response. */
export const AvailabilityResponse = z.object({ slots: z.array(AvailabilitySlot) });
export type AvailabilityResponse = z.infer<typeof AvailabilityResponse>;

export const StudyTaskKind = z.enum(['lesson', 'practice', 'review', 'mock_exam']);
export type StudyTaskKind = z.infer<typeof StudyTaskKind>;

export const StudyTaskStatus = z.enum(['pending', 'done', 'skipped', 'moved']);
export type StudyTaskStatus = z.infer<typeof StudyTaskStatus>;

export const StudyPlanStatus = z.enum(['proposed', 'approved', 'superseded']);
export type StudyPlanStatus = z.infer<typeof StudyPlanStatus>;

export const StudyTask = z.object({
  id: Id,
  planId: Id,
  studentId: Id,
  kind: StudyTaskKind,
  topicId: Id.nullable(),
  objectiveId: Id.nullable(),
  /** The exam this task prepares for (BE-PLN-03). */
  eventId: Id.nullable(),
  scheduledFor: IsoDateTime,
  durationMinutes: z.number().int(),
  status: StudyTaskStatus,
  sessionId: Id.nullable(),
  assessmentId: Id.nullable(),
  completedAt: IsoDateTime.nullable(),
});
export type StudyTask = z.infer<typeof StudyTask>;

export const StudyPlan = z.object({
  id: Id,
  studentId: Id,
  /** Monday of the week, family timezone. */
  weekStart: IsoDate,
  status: StudyPlanStatus,
  generatedAt: IsoDateTime,
  approvedAt: IsoDateTime.nullable(),
  tasks: z.array(StudyTask),
});
export type StudyPlan = z.infer<typeof StudyPlan>;

/** `GET /v1/students/:id/plan?week=YYYY-MM-DD`: any date of the week (default: this week). */
export const PlanQuery = z.object({ week: IsoDate.optional() }).strict();
export type PlanQuery = z.infer<typeof PlanQuery>;

/** `GET /v1/students/:id/plan` response; `plan` is null when the week has no plan yet. */
export const PlanResponse = z.object({ plan: StudyPlan.nullable() });
export type PlanResponse = z.infer<typeof PlanResponse>;

/** Planner warnings (packages/engine `PlanWarning`). */
export const PlanWarning = z.discriminatedUnion('code', [
  z.object({ code: z.literal('NO_SLOT_BEFORE_EXAM'), eventId: Id, date: IsoDate }),
  z.object({ code: z.literal('NO_SLOT_FOR_MOCK_EXAM'), eventId: Id }),
]);
export type PlanWarning = z.infer<typeof PlanWarning>;

/** `POST /v1/students/:id/plan/generate` (guardian): a new `proposed` plan for the week. */
export const GeneratePlanRequest = z.object({ week: IsoDate.optional() }).strict();
export type GeneratePlanRequest = z.infer<typeof GeneratePlanRequest>;

export const GeneratePlanResponse = z.object({
  plan: StudyPlan,
  warnings: z.array(PlanWarning),
});
export type GeneratePlanResponse = z.infer<typeof GeneratePlanResponse>;

/** `POST /v1/plans/:id/approve` response. */
export const ApprovePlanResponse = z.object({ plan: StudyPlan });
export type ApprovePlanResponse = z.infer<typeof ApprovePlanResponse>;

/**
 * `PATCH /v1/study-tasks/:id` (guardian or the student): mark done, skip, or move to a new start
 * (inside availability and outside quiet hours). Moving keeps the task as a new `pending` row
 * and marks the old one `moved` (BE-PLN-06).
 */
export const UpdateStudyTaskRequest = z.discriminatedUnion('action', [
  z.object({ action: z.literal('done') }).strict(),
  z.object({ action: z.literal('skip') }).strict(),
  z.object({ action: z.literal('move'), scheduledFor: IsoDateTime }).strict(),
]);
export type UpdateStudyTaskRequest = z.infer<typeof UpdateStudyTaskRequest>;

export const UpdateStudyTaskResponse = z.object({
  task: StudyTask,
  /** The new pending task after a move. */
  replacement: StudyTask.nullable(),
});
export type UpdateStudyTaskResponse = z.infer<typeof UpdateStudyTaskResponse>;
