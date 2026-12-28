// Curriculum: subjects, topics ("temas") and learning objectives ("pilares") per student
// (specs/backend.md §4 Curriculum, DB-20). Contract change: reviewed by both developers.
import { z } from 'zod';
import { Id, IsoDateTime } from '../m1/common.ts';

/** A global subject as it applies to one student (`GET /v1/students/:id/subjects`). */
export const StudentSubject = z.object({
  id: Id,
  code: z.string(),
  nameEs: z.string(),
  nameEn: z.string(),
  isLanguage: z.boolean(),
  /** Listed in `student_subjects` for the current school year. */
  enrolled: z.boolean(),
  topicCount: z.number().int().nonnegative(),
});
export type StudentSubject = z.infer<typeof StudentSubject>;

export const StudentSubjectList = z.object({ subjects: z.array(StudentSubject) });
export type StudentSubjectList = z.infer<typeof StudentSubjectList>;

export const TopicSource = z.enum(['material', 'template', 'manual']);
export type TopicSource = z.infer<typeof TopicSource>;

export const Topic = z.object({
  id: Id,
  studentId: Id,
  subjectId: Id,
  title: z.string(),
  summary: z.string().nullable(),
  grade: z.number().int(),
  source: TopicSource,
  templateTopicId: Id.nullable(),
  termLabel: z.string().nullable(),
  position: z.number().int(),
  objectiveCount: z.number().int().nonnegative(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Topic = z.infer<typeof Topic>;

/** `GET /v1/students/:id/topics?subjectId` response. */
export const TopicList = z.object({ topics: z.array(Topic) });
export type TopicList = z.infer<typeof TopicList>;

/** A learning objective == a "pilar" (DB-20). */
export const LearningObjective = z.object({
  id: Id,
  topicId: Id,
  title: z.string(),
  description: z.string().nullable(),
  position: z.number().int(),
  templateObjectiveId: Id.nullable(),
});
export type LearningObjective = z.infer<typeof LearningObjective>;

/** `GET /v1/topics/:id` response. */
export const TopicDetail = Topic.extend({ objectives: z.array(LearningObjective) });
export type TopicDetail = z.infer<typeof TopicDetail>;

/** `GET /v1/students/:id/topics` query. */
export const TopicListQuery = z.object({ subjectId: Id.optional() }).strict();
export type TopicListQuery = z.infer<typeof TopicListQuery>;

export const TopicTitle = z.string().trim().min(1).max(120);
export const ObjectiveTitle = z.string().trim().min(1).max(200);
const Description = z.string().trim().min(1).max(1000);
const Position = z.number().int().min(0).max(10_000);

const nonEmpty = (v: object) => Object.keys(v).length > 0;

/** `PATCH /v1/topics/:id` body (guardian). */
export const UpdateTopicRequest = z
  .object({
    title: TopicTitle.optional(),
    summary: Description.nullable().optional(),
    termLabel: z.string().trim().min(1).max(60).nullable().optional(),
    position: Position.optional(),
  })
  .strict()
  .refine(nonEmpty, 'Empty update');
export type UpdateTopicRequest = z.infer<typeof UpdateTopicRequest>;

/** `PATCH /v1/objectives/:id` body (guardian). */
export const UpdateObjectiveRequest = z
  .object({
    title: ObjectiveTitle.optional(),
    description: Description.nullable().optional(),
    position: Position.optional(),
  })
  .strict()
  .refine(nonEmpty, 'Empty update');
export type UpdateObjectiveRequest = z.infer<typeof UpdateObjectiveRequest>;

/** A topic has 3 to 6 learning objectives (BE-ING-02, BE-ING-05). */
export const MIN_OBJECTIVES = 3;
export const MAX_OBJECTIVES = 6;
