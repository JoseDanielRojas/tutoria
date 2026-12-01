// Admin panel API, M12 (specs/backend.md §4 Admin, BE-ADM-01..06). Platform admins only
// (`profiles.role = admin`). Every read of family data is audit logged (DB-33).
// Contract change: reviewed by both developers.
import { z } from 'zod';
import { Id, IsoDate, IsoDateTime, SchoolLevel } from '../m1/common.ts';
import { DataRequestKind, DataRequestStatus } from '../privacy/index.ts';
import { SafetyAlertStatus, SafetyCategory, SafetySeverity } from '../safety/index.ts';

const Usd = z.number().nonnegative();

/** Paging for admin lists: opaque cursor from the previous page's `nextCursor`. */
export const AdminPageQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z
      .string()
      .regex(/^\d{1,9}$/)
      .optional(),
  })
  .strict();
export type AdminPageQuery = z.infer<typeof AdminPageQuery>;

// --- Families (BE-ADM-02) -----------------------------------------------------------------

export const AdminFamilySummary = z.object({
  id: Id,
  name: z.string(),
  plan: z.string(),
  countryCode: z.string(),
  timezone: z.string(),
  createdAt: IsoDateTime,
  closedAt: IsoDateTime.nullable(),
  guardianCount: z.number().int().nonnegative(),
  studentCount: z.number().int().nonnegative(),
  aiMonthlyBudgetUsd: Usd,
  /** Spend in the current UTC month. */
  aiSpendMonthUsd: Usd,
});
export type AdminFamilySummary = z.infer<typeof AdminFamilySummary>;

export const AdminFamilyList = z.object({
  families: z.array(AdminFamilySummary),
  nextCursor: z.string().nullable(),
});
export type AdminFamilyList = z.infer<typeof AdminFamilyList>;

export const AdminFamilyDetail = z.object({
  family: AdminFamilySummary,
  guardians: z.array(
    z.object({
      id: Id,
      displayName: z.string(),
      email: z.string(),
      isFamilyOwner: z.boolean(),
      createdAt: IsoDateTime,
    }),
  ),
  students: z.array(
    z.object({
      id: Id,
      displayName: z.string(),
      grade: z.number().int(),
      level: SchoolLevel,
      createdAt: IsoDateTime,
    }),
  ),
  dataRequests: z.array(
    z.object({
      id: Id,
      kind: DataRequestKind,
      status: DataRequestStatus,
      studentId: Id.nullable(),
      createdAt: IsoDateTime,
      completedAt: IsoDateTime.nullable(),
    }),
  ),
});
export type AdminFamilyDetail = z.infer<typeof AdminFamilyDetail>;

// --- AI usage (BE-ADM-03) -----------------------------------------------------------------

/** `GET /v1/admin/usage` query: UTC dates, inclusive, at most 366 days. */
export const AdminUsageQuery = z
  .object({ from: IsoDate, to: IsoDate, familyId: Id.optional() })
  .strict()
  .refine((q) => q.from <= q.to, { message: 'from must be ≤ to', path: ['from'] })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) <= 365 * 86_400_000, {
    message: 'range too long',
    path: ['to'],
  });
export type AdminUsageQuery = z.infer<typeof AdminUsageQuery>;

const UsageTotals = { costUsd: Usd, calls: z.number().int().nonnegative() };

export const AdminUsage = z.object({
  from: IsoDate,
  to: IsoDate,
  totalUsd: Usd,
  calls: z.number().int().nonnegative(),
  byDay: z.array(z.object({ day: IsoDate, ...UsageTotals })),
  byModel: z.array(
    z.object({
      model: z.string(),
      ...UsageTotals,
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
    }),
  ),
  byFeature: z.array(z.object({ feature: z.string(), ...UsageTotals })),
  /** Top 20 families by spend in the range (ids only). */
  topFamilies: z.array(z.object({ familyId: Id, ...UsageTotals })),
});
export type AdminUsage = z.infer<typeof AdminUsage>;

// --- Safety alerts queue (BE-ADM-04, FE-ADM-04) ---------------------------------------------

export const AdminSafetyAlertQuery = AdminPageQuery.extend({
  status: SafetyAlertStatus.optional(),
  severity: SafetySeverity.optional(),
}).strict();
export type AdminSafetyAlertQuery = z.infer<typeof AdminSafetyAlertQuery>;

/** Queue row: no excerpt (shown only on explicit open, which is logged). */
export const AdminSafetyAlert = z.object({
  id: Id,
  familyId: Id,
  studentId: Id,
  sessionId: Id.nullable(),
  category: SafetyCategory,
  severity: SafetySeverity,
  status: SafetyAlertStatus,
  notifiedAt: IsoDateTime.nullable(),
  reviewedAt: IsoDateTime.nullable(),
  createdAt: IsoDateTime,
});
export type AdminSafetyAlert = z.infer<typeof AdminSafetyAlert>;

export const AdminSafetyAlertList = z.object({
  alerts: z.array(AdminSafetyAlert),
  nextCursor: z.string().nullable(),
});
export type AdminSafetyAlertList = z.infer<typeof AdminSafetyAlertList>;

/** `GET /v1/admin/safety-alerts/:id`: includes the excerpt; audit logged. */
export const AdminSafetyAlertDetail = AdminSafetyAlert.extend({ excerpt: z.string() });
export type AdminSafetyAlertDetail = z.infer<typeof AdminSafetyAlertDetail>;

// --- Curriculum templates (BE-ADM-05, DB-20) -------------------------------------------------

export const CountryCode = z.string().regex(/^[A-Z]{2}$/);

export const AdminCurriculumQuery = z
  .object({
    countryCode: CountryCode.optional(),
    subjectId: Id.optional(),
    grade: z.coerce.number().int().min(1).max(13).optional(),
  })
  .strict();
export type AdminCurriculumQuery = z.infer<typeof AdminCurriculumQuery>;

export const TemplateObjective = z.object({
  id: Id,
  title: z.string(),
  description: z.string().nullable(),
  position: z.number().int(),
});
export type TemplateObjective = z.infer<typeof TemplateObjective>;

export const TemplateTopic = z.object({
  id: Id,
  countryCode: z.string(),
  subjectId: Id,
  grade: z.number().int(),
  title: z.string(),
  position: z.number().int(),
  officialRef: z.string().nullable(),
  createdAt: IsoDateTime,
  objectives: z.array(TemplateObjective),
});
export type TemplateTopic = z.infer<typeof TemplateTopic>;

export const TemplateTopicList = z.object({ topics: z.array(TemplateTopic) });
export type TemplateTopicList = z.infer<typeof TemplateTopicList>;

const TemplateObjectiveInput = z
  .object({
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(2000).optional(),
  })
  .strict();

/** `POST /v1/admin/curriculum/topics`. Objectives keep the given order. */
export const CreateTemplateTopicRequest = z
  .object({
    countryCode: CountryCode.default('CR'),
    subjectId: Id,
    grade: z.number().int().min(1).max(13),
    title: z.string().trim().min(1).max(300),
    position: z.number().int().min(0).max(10_000).optional(),
    officialRef: z.string().trim().max(200).optional(),
    objectives: z.array(TemplateObjectiveInput).max(30).default([]),
  })
  .strict();
export type CreateTemplateTopicRequest = z.infer<typeof CreateTemplateTopicRequest>;

/** `PATCH /v1/admin/curriculum/topics/:id`. `objectives`, when present, replaces the list. */
export const UpdateTemplateTopicRequest = z
  .object({
    grade: z.number().int().min(1).max(13).optional(),
    title: z.string().trim().min(1).max(300).optional(),
    position: z.number().int().min(0).max(10_000).optional(),
    officialRef: z.string().trim().max(200).nullable().optional(),
    objectives: z.array(TemplateObjectiveInput).max(30).optional(),
  })
  .strict();
export type UpdateTemplateTopicRequest = z.infer<typeof UpdateTemplateTopicRequest>;

// --- Budgets (BE-ADM-06, BE-AI-04) -------------------------------------------------------------

export const BudgetLevel = z.enum(['ok', 'warning', 'exceeded']);
export type BudgetLevel = z.infer<typeof BudgetLevel>;

export const AdminBudget = z.object({
  familyId: Id,
  monthlyBudgetUsd: Usd,
  spentUsd: Usd,
  level: BudgetLevel,
});
export type AdminBudget = z.infer<typeof AdminBudget>;

/** `GET /v1/admin/budgets`: current UTC month, highest spend ratio first. */
export const AdminBudgetList = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  budgets: z.array(AdminBudget),
  nextCursor: z.string().nullable(),
});
export type AdminBudgetList = z.infer<typeof AdminBudgetList>;

/** `PUT /v1/admin/budgets/:familyId`. */
export const UpdateBudgetRequest = z
  .object({ monthlyBudgetUsd: z.number().min(0).max(10_000).multipleOf(0.01) })
  .strict();
export type UpdateBudgetRequest = z.infer<typeof UpdateBudgetRequest>;
