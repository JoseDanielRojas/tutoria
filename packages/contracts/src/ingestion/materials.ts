// Materials (specs/backend.md §4 Materials, §5 BE-ING-01..07). Contract change: reviewed by
// both developers.
import { z } from 'zod';
import { Id, IsoDateTime } from '../m1/common.ts';
import {
  MAX_OBJECTIVES,
  MIN_OBJECTIVES,
  ObjectiveTitle,
  TopicDetail,
  TopicTitle,
} from './curriculum.ts';

/** Pages (uploads) per material. */
export const MAX_MATERIAL_PAGES = 10;

export const MaterialKind = z.enum(['photo', 'pdf', 'document']);
export type MaterialKind = z.infer<typeof MaterialKind>;

/**
 * `uploaded` (queued) → `processing` (material.extract running) → `needs_confirmation` (proposal
 * ready, BE-ING-03/04) → `ready` (confirmed, BE-ING-05). `failed` when extraction cannot finish.
 */
export const MaterialStatus = z.enum([
  'uploaded',
  'processing',
  'needs_confirmation',
  'ready',
  'failed',
]);
export type MaterialStatus = z.infer<typeof MaterialStatus>;

/** Extraction warnings. `ILLEGIBLE_PAGE`: ask the user to retake the photo (BE-ING-03). */
export const MaterialWarning = z.enum([
  'ILLEGIBLE_PAGE',
  'PARTIAL_PAGE',
  'NOT_SCHOOL_MATERIAL',
  'CONTAINS_PERSONAL_DATA',
  'MULTIPLE_TOPICS',
]);
export type MaterialWarning = z.infer<typeof MaterialWarning>;

/**
 * Why processing stopped (`materials.error`). On a `failed` material it is the extraction
 * failure; on a `ready` material it is an embedding failure (`embedded` stays false).
 */
export const MaterialErrorCode = z.enum([
  'AI_BUDGET_EXCEEDED',
  'AI_UNAVAILABLE',
  'CONSENT_REQUIRED',
  'UPLOAD_MISSING',
  'INTERNAL',
]);
export type MaterialErrorCode = z.infer<typeof MaterialErrorCode>;

/** BE-ING-04 proposal: file under an existing topic (similarity ≥ 0.85) or create a new one. */
export const MaterialProposal = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('existing_topic'),
    topicId: Id,
    similarity: z.number().min(-1).max(1),
  }),
  z.object({ action: z.literal('new_topic') }),
]);
export type MaterialProposal = z.infer<typeof MaterialProposal>;

/** What extraction detected (`materials.detection`), shown for the user to confirm (M3-AC). */
export const MaterialDetection = z.object({
  subjectId: Id.nullable(),
  subjectCode: z.string().nullable(),
  topicTitle: z.string(),
  objectives: z.array(z.object({ title: z.string(), templateObjectiveId: Id.nullable() })),
  /** Lowest page legibility, 0..1. */
  legibility: z.number().min(0).max(1),
  language: z.string(),
  warnings: z.array(MaterialWarning),
  /** BE-ING-07 template link, when a template curriculum matched. */
  templateTopicId: Id.nullable(),
  proposal: MaterialProposal,
  pages: z.array(
    z.object({ pageNumber: z.number().int().positive(), legibility: z.number().min(0).max(1) }),
  ),
});
export type MaterialDetection = z.infer<typeof MaterialDetection>;

/** `POST /v1/materials` body. Uploads become pages in the given order. */
export const CreateMaterialRequest = z
  .object({
    studentId: Id,
    uploadIds: z
      .array(Id)
      .min(1)
      .max(MAX_MATERIAL_PAGES)
      .refine((ids) => new Set(ids).size === ids.length, 'Duplicate uploadId'),
    /** Subject id the user picked before uploading, if any. */
    subjectHint: Id.optional(),
  })
  .strict();
export type CreateMaterialRequest = z.infer<typeof CreateMaterialRequest>;

export const MaterialSummary = z.object({
  id: Id,
  studentId: Id,
  kind: MaterialKind,
  status: MaterialStatus,
  subjectId: Id.nullable(),
  topicId: Id.nullable(),
  title: z.string().nullable(),
  error: MaterialErrorCode.nullable(),
  /** Chunks stored for retrieval (BE-ING-06). */
  embedded: z.boolean(),
  pageCount: z.number().int().nonnegative(),
  createdAt: IsoDateTime,
  confirmedAt: IsoDateTime.nullable(),
});
export type MaterialSummary = z.infer<typeof MaterialSummary>;

export const MaterialPage = z.object({
  pageNumber: z.number().int().positive(),
  legibility: z.number().min(0).max(1).nullable(),
  /** Signed read URL of the private object, valid ≤ 10 minutes (CLAUDE.md). */
  url: z.url(),
  urlExpiresAt: IsoDateTime,
});
export type MaterialPage = z.infer<typeof MaterialPage>;

/** `GET /v1/materials/:id` (and `POST /v1/materials`) response. */
export const Material = MaterialSummary.extend({
  detection: MaterialDetection.nullable(),
  pages: z.array(MaterialPage),
});
export type Material = z.infer<typeof Material>;

/** `GET /v1/students/:id/materials` query: newest first, keyset by `before` (a `createdAt`). */
export const MaterialListQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    before: IsoDateTime.optional(),
  })
  .strict();
export type MaterialListQuery = z.infer<typeof MaterialListQuery>;

export const MaterialList = z.object({ materials: z.array(MaterialSummary) });
export type MaterialList = z.infer<typeof MaterialList>;

const ConfirmObjective = z
  .object({
    /** Existing objective of `topicId` to rename. Omit to add a new objective. */
    id: Id.optional(),
    title: ObjectiveTitle,
    description: z.string().trim().min(1).max(1000).optional(),
    templateObjectiveId: Id.optional(),
  })
  .strict();

/**
 * `POST /v1/materials/:id/confirm` body (BE-ING-05, M3-AC): the user's corrected classification.
 * Exactly one of `topicId` (add to an existing topic of `subjectId`) or `newTopic`. With
 * `newTopic`, `objectives` are the 3-6 new objectives. With `topicId`, `objectives` renames
 * (`id`) or adds objectives; existing ones are never deleted and the topic must end with 3-6.
 */
export const ConfirmMaterialRequest = z
  .object({
    subjectId: Id,
    topicId: Id.optional(),
    newTopic: z
      .object({
        title: TopicTitle,
        summary: z.string().trim().min(1).max(1000).optional(),
        termLabel: z.string().trim().min(1).max(60).optional(),
        templateTopicId: Id.optional(),
      })
      .strict()
      .optional(),
    objectives: z.array(ConfirmObjective).max(MAX_OBJECTIVES),
  })
  .strict()
  .superRefine((v, ctx) => {
    if ((v.topicId === undefined) === (v.newTopic === undefined)) {
      ctx.addIssue({ code: 'custom', path: ['topicId'], message: 'topicId xor newTopic' });
    }
    if (v.newTopic !== undefined) {
      if (v.objectives.length < MIN_OBJECTIVES) {
        ctx.addIssue({
          code: 'too_small',
          origin: 'array',
          minimum: MIN_OBJECTIVES,
          inclusive: true,
          path: ['objectives'],
          message: 'A new topic needs 3-6 objectives',
        });
      }
      if (v.objectives.some((o) => o.id !== undefined)) {
        ctx.addIssue({ code: 'custom', path: ['objectives'], message: 'New topic: no ids' });
      }
    }
    const ids = v.objectives.flatMap((o) => (o.id === undefined ? [] : [o.id]));
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: 'custom', path: ['objectives'], message: 'Duplicate objective id' });
    }
  });
export type ConfirmMaterialRequest = z.infer<typeof ConfirmMaterialRequest>;

/** `POST /v1/materials/:id/confirm` response. */
export const ConfirmMaterialResponse = z.object({ material: Material, topic: TopicDetail });
export type ConfirmMaterialResponse = z.infer<typeof ConfirmMaterialResponse>;
