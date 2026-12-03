// Admin panel, M12 [BE-ADM-01..06]. Platform admins have no family, so RLS gives them nothing:
// every query here uses the service role (DB-04) and every read of family data writes one
// `audit_log` row per family touched (DB-33), visible to that family's guardians.
import {
  BudgetLevel,
  DataRequestKind,
  DataRequestStatus,
  SafetyAlertStatus,
  SafetyCategory,
  SafetySeverity,
  SchoolLevel,
  type AdminBudget,
  type AdminBudgetList,
  type AdminCurriculumQuery,
  type AdminFamilyDetail,
  type AdminFamilyList,
  type AdminFamilySummary,
  type AdminPageQuery,
  type AdminSafetyAlert,
  type AdminSafetyAlertDetail,
  type AdminSafetyAlertList,
  type AdminSafetyAlertQuery,
  type AdminUsage,
  type AdminUsageQuery,
  type CreateTemplateTopicRequest,
  type TemplateTopic,
  type UpdateBudgetRequest,
  type UpdateTemplateTopicRequest,
} from '@tutoria/contracts';
import { budgetLevel } from '@tutoria/ai';
import type { DB } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { sql, type Transaction } from 'kysely';
import type { ApiDeps } from '../../deps.ts';
import { writeAudit } from '../../lib/audit.ts';
import type { AdminAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { monthWindow } from '../../lib/month.ts';
import { PG, pgErrorCode } from '../../lib/pg-errors.ts';
import { ADMIN_ONLY_CATEGORIES } from '../safety/privileged/alerts.ts';

type Tx = Transaction<DB>;

/** One audit row per family read [DB-33]. */
async function auditFamilies(
  tx: Tx,
  admin: AdminAuth,
  action: string,
  entityType: string,
  reads: readonly { familyId: string; entityId: string | null }[],
): Promise<void> {
  await writeAudit(
    tx,
    reads.map((r) => ({
      actorId: admin.profileId,
      actorRole: 'admin' as const,
      familyId: r.familyId,
      action,
      entityType,
      entityId: r.entityId,
    })),
  );
}

function crossFamily(reason: string) {
  return { actor: 'admin', familyId: null, reason } as const;
}

function pageOf(page: AdminPageQuery): { offset: number; limit: number } {
  return { offset: page.cursor === undefined ? 0 : Number(page.cursor), limit: page.limit };
}

function nextCursor(offset: number, limit: number, fetched: number): string | null {
  return fetched > limit ? String(offset + limit) : null;
}

const money = (v: string | number | null | undefined): number =>
  Math.round(Number(v ?? 0) * 1e6) / 1e6;

// --- Families (BE-ADM-02) -----------------------------------------------------------------

function familySummaryQuery(tx: Tx, monthStart: Date, monthEnd: Date) {
  return tx.selectFrom('families as f').select((eb) => [
    'f.id',
    'f.name',
    'f.plan',
    'f.country_code',
    'f.timezone',
    'f.created_at',
    'f.closed_at',
    'f.ai_monthly_budget_usd',
    eb
      .selectFrom('profiles as p')
      .select(eb.fn.countAll<string>().as('n'))
      .whereRef('p.family_id', '=', 'f.id')
      .as('guardian_count'),
    eb
      .selectFrom('students as s')
      .select(eb.fn.countAll<string>().as('n'))
      .whereRef('s.family_id', '=', 'f.id')
      .as('student_count'),
    eb
      .selectFrom('ai_usage as u')
      .select(sql<string>`coalesce(sum(u.cost_usd), 0)`.as('n'))
      .whereRef('u.family_id', '=', 'f.id')
      .where('u.created_at', '>=', monthStart)
      .where('u.created_at', '<', monthEnd)
      .as('spend_month'),
  ]);
}

type FamilySummaryRow = Awaited<
  ReturnType<ReturnType<typeof familySummaryQuery>['executeTakeFirstOrThrow']>
>;

function toFamilySummary(r: FamilySummaryRow): AdminFamilySummary {
  return {
    id: r.id,
    name: r.name,
    plan: r.plan,
    countryCode: r.country_code,
    timezone: r.timezone,
    createdAt: r.created_at.toISOString(),
    closedAt: r.closed_at?.toISOString() ?? null,
    guardianCount: Number(r.guardian_count ?? 0),
    studentCount: Number(r.student_count ?? 0),
    aiMonthlyBudgetUsd: money(r.ai_monthly_budget_usd),
    aiSpendMonthUsd: money(r.spend_month),
  };
}

export async function listFamilies(
  api: ApiDeps,
  admin: AdminAuth,
  page: AdminPageQuery,
): Promise<AdminFamilyList> {
  const { offset, limit } = pageOf(page);
  const { start, end } = monthWindow(api.now());
  return withServiceRole(api.db, crossFamily('admin.list_families'), async (tx) => {
    const rows = await familySummaryQuery(tx, start, end)
      .orderBy('f.created_at', 'desc')
      .orderBy('f.id')
      .offset(offset)
      .limit(limit + 1)
      .execute();
    const visible = rows.slice(0, limit);
    await auditFamilies(
      tx,
      admin,
      'admin.list_families',
      'family',
      visible.map((r) => ({ familyId: r.id, entityId: r.id })),
    );
    return {
      families: visible.map(toFamilySummary),
      nextCursor: nextCursor(offset, limit, rows.length),
    };
  });
}

export async function getFamily(
  api: ApiDeps,
  admin: AdminAuth,
  familyId: string,
): Promise<AdminFamilyDetail> {
  const { start, end } = monthWindow(api.now());
  return withServiceRole(
    api.db,
    { actor: 'admin', familyId, reason: 'admin.view_family' },
    async (tx, scope) => {
      const fam = scope.familyId ?? '';
      const family = await familySummaryQuery(tx, start, end)
        .where('f.id', '=', fam)
        .executeTakeFirst();
      if (!family) throw new AppError('NOT_FOUND');
      const guardians = await tx
        .selectFrom('profiles')
        .select(['id', 'display_name', 'email', 'is_family_owner', 'created_at'])
        .where('family_id', '=', fam)
        .orderBy('created_at')
        .execute();
      const students = await tx
        .selectFrom('students')
        .select(['id', 'display_name', 'grade', 'level', 'created_at'])
        .where('family_id', '=', fam)
        .orderBy('created_at')
        .execute();
      const requests = await tx
        .selectFrom('data_requests')
        .select(['id', 'kind', 'status', 'student_id', 'created_at', 'completed_at'])
        .where('family_id', '=', fam)
        .orderBy('created_at', 'desc')
        .limit(50)
        .execute();
      await auditFamilies(tx, admin, 'admin.view_family', 'family', [
        { familyId: fam, entityId: fam },
      ]);
      return {
        family: toFamilySummary(family),
        guardians: guardians.map((g) => ({
          id: g.id,
          displayName: g.display_name,
          email: g.email,
          isFamilyOwner: g.is_family_owner,
          createdAt: g.created_at.toISOString(),
        })),
        students: students.map((s) => ({
          id: s.id,
          displayName: s.display_name,
          grade: s.grade,
          level: SchoolLevel.parse(s.level),
          createdAt: s.created_at.toISOString(),
        })),
        dataRequests: requests.map((d) => ({
          id: d.id,
          kind: DataRequestKind.parse(d.kind),
          status: DataRequestStatus.parse(d.status),
          studentId: d.student_id,
          createdAt: d.created_at.toISOString(),
          completedAt: d.completed_at?.toISOString() ?? null,
        })),
      };
    },
  );
}

// --- AI usage (BE-ADM-03) -----------------------------------------------------------------

export async function getUsage(
  api: ApiDeps,
  admin: AdminAuth,
  query: AdminUsageQuery,
): Promise<AdminUsage> {
  const from = new Date(`${query.from}T00:00:00Z`);
  const to = new Date(Date.parse(`${query.to}T00:00:00Z`) + 86_400_000);
  const scope = query.familyId
    ? ({ actor: 'admin', familyId: query.familyId, reason: 'admin.view_usage' } as const)
    : crossFamily('admin.view_usage');
  return withServiceRole(api.db, scope, async (tx) => {
    const base = () => {
      let q = tx
        .selectFrom('ai_usage')
        .where('created_at', '>=', from)
        .where('created_at', '<', to);
      if (query.familyId) q = q.where('family_id', '=', query.familyId);
      return q;
    };
    const cost = sql<string>`coalesce(sum(cost_usd), 0)`.as('cost');
    const calls = sql<string>`count(*)`.as('calls');
    const total = await base().select([cost, calls]).executeTakeFirstOrThrow();
    const byDay = await base()
      .select([
        sql<string>`to_char(created_at at time zone 'UTC', 'YYYY-MM-DD')`.as('day'),
        cost,
        calls,
      ])
      .groupBy('day')
      .orderBy('day')
      .execute();
    const byModel = await base()
      .select([
        'model',
        cost,
        calls,
        sql<string>`coalesce(sum(input_tokens), 0)`.as('input_tokens'),
        sql<string>`coalesce(sum(output_tokens), 0)`.as('output_tokens'),
      ])
      .groupBy('model')
      .orderBy('cost', 'desc')
      .execute();
    const byFeature = await base()
      .select(['feature', cost, calls])
      .groupBy('feature')
      .orderBy('cost', 'desc')
      .execute();
    const top = await base()
      .select(['family_id', cost, calls])
      .where('family_id', 'is not', null)
      .groupBy('family_id')
      .orderBy('cost', 'desc')
      .limit(20)
      .execute();
    const familyIds = [
      ...new Set([
        ...top.map((t) => t.family_id ?? ''),
        ...(query.familyId ? [query.familyId] : []),
      ]),
    ].filter((id) => id !== '');
    await auditFamilies(
      tx,
      admin,
      'admin.view_usage',
      'ai_usage',
      familyIds.map((familyId) => ({ familyId, entityId: null })),
    );
    return {
      from: query.from,
      to: query.to,
      totalUsd: money(total.cost),
      calls: Number(total.calls),
      byDay: byDay.map((d) => ({ day: d.day, costUsd: money(d.cost), calls: Number(d.calls) })),
      byModel: byModel.map((m) => ({
        model: m.model,
        costUsd: money(m.cost),
        calls: Number(m.calls),
        inputTokens: Number(m.input_tokens),
        outputTokens: Number(m.output_tokens),
      })),
      byFeature: byFeature.map((f) => ({
        feature: f.feature,
        costUsd: money(f.cost),
        calls: Number(f.calls),
      })),
      topFamilies: top.map((t) => ({
        familyId: t.family_id ?? '',
        costUsd: money(t.cost),
        calls: Number(t.calls),
      })),
    };
  });
}

// --- Safety alerts queue (BE-ADM-04) ------------------------------------------------------

const ALERT_COLUMNS = [
  'id',
  'family_id',
  'student_id',
  'session_id',
  'category',
  'severity',
  'status',
  'notified_at',
  'reviewed_at',
  'created_at',
] as const;

interface AdminAlertRow {
  id: string;
  family_id: string;
  student_id: string;
  session_id: string | null;
  category: string;
  severity: string;
  status: string;
  notified_at: Date | null;
  reviewed_at: Date | null;
  created_at: Date;
}

function toAdminAlert(r: AdminAlertRow): AdminSafetyAlert {
  return {
    id: r.id,
    familyId: r.family_id,
    studentId: r.student_id,
    sessionId: r.session_id,
    category: SafetyCategory.parse(r.category),
    severity: SafetySeverity.parse(r.severity),
    status: SafetyAlertStatus.parse(r.status),
    notifiedAt: r.notified_at?.toISOString() ?? null,
    reviewedAt: r.reviewed_at?.toISOString() ?? null,
    createdAt: r.created_at.toISOString(),
  };
}

export async function listSafetyAlerts(
  api: ApiDeps,
  admin: AdminAuth,
  query: AdminSafetyAlertQuery,
): Promise<AdminSafetyAlertList> {
  const { offset, limit } = pageOf(query);
  return withServiceRole(api.db, crossFamily('admin.list_safety_alerts'), async (tx) => {
    let q = tx.selectFrom('safety_alerts').select(ALERT_COLUMNS);
    if (query.status) q = q.where('status', '=', query.status);
    if (query.severity) q = q.where('severity', '=', query.severity);
    // BE-SAF-02 interim: unreviewed admin-only (`abuse`) alerts have no guardian path, so they
    // lead the queue; then newest first.
    const rows = await q
      .orderBy(
        sql`(category in (${sql.join([...ADMIN_ONLY_CATEGORIES])}) and status <> 'reviewed')`,
        'desc',
      )
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .offset(offset)
      .limit(limit + 1)
      .execute();
    const visible = rows.slice(0, limit);
    await auditFamilies(
      tx,
      admin,
      'admin.list_safety_alerts',
      'safety_alert',
      visible.map((r) => ({ familyId: r.family_id, entityId: r.id })),
    );
    return {
      alerts: visible.map(toAdminAlert),
      nextCursor: nextCursor(offset, limit, rows.length),
    };
  });
}

/** Opening one alert shows the excerpt and is logged as such (FE-ADM-04). */
export async function getSafetyAlert(
  api: ApiDeps,
  admin: AdminAuth,
  id: string,
): Promise<AdminSafetyAlertDetail> {
  return withServiceRole(api.db, crossFamily('admin.view_safety_alert'), async (tx) => {
    const row = await tx
      .selectFrom('safety_alerts')
      .select([...ALERT_COLUMNS, 'excerpt'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw new AppError('NOT_FOUND');
    await auditFamilies(tx, admin, 'admin.view_safety_alert_excerpt', 'safety_alert', [
      { familyId: row.family_id, entityId: row.id },
    ]);
    return { ...toAdminAlert(row), excerpt: row.excerpt };
  });
}

export async function reviewSafetyAlert(
  api: ApiDeps,
  admin: AdminAuth,
  id: string,
): Promise<AdminSafetyAlert> {
  const now = api.now();
  return withServiceRole(api.db, crossFamily('admin.review_safety_alert'), async (tx) => {
    const current = await tx
      .selectFrom('safety_alerts')
      .select(ALERT_COLUMNS)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!current) throw new AppError('NOT_FOUND');
    let row: AdminAlertRow = current;
    if (current.status !== 'reviewed') {
      row = await tx
        .updateTable('safety_alerts')
        .set({ status: 'reviewed', reviewed_by: admin.profileId, reviewed_at: now })
        .where('id', '=', id)
        .where('family_id', '=', current.family_id)
        .returning(ALERT_COLUMNS)
        .executeTakeFirstOrThrow();
    }
    await auditFamilies(tx, admin, 'admin.review_safety_alert', 'safety_alert', [
      { familyId: current.family_id, entityId: id },
    ]);
    return toAdminAlert(row);
  });
}

// --- Curriculum templates (BE-ADM-05) -------------------------------------------------------
// Global catalog (no family data): no audit rows.

async function loadTopics(tx: Tx, where: AdminCurriculumQuery & { id?: string }) {
  let q = tx
    .selectFrom('template_topics')
    .select([
      'id',
      'country_code',
      'subject_id',
      'grade',
      'title',
      'position',
      'official_ref',
      'created_at',
    ]);
  if (where.id) q = q.where('id', '=', where.id);
  if (where.countryCode) q = q.where('country_code', '=', where.countryCode);
  if (where.subjectId) q = q.where('subject_id', '=', where.subjectId);
  if (where.grade !== undefined) q = q.where('grade', '=', where.grade);
  const topics = await q.orderBy('grade').orderBy('position').orderBy('title').limit(500).execute();
  const ids = topics.map((t) => t.id);
  const objectives =
    ids.length === 0
      ? []
      : await tx
          .selectFrom('template_objectives')
          .select(['id', 'template_topic_id', 'title', 'description', 'position'])
          .where('template_topic_id', 'in', ids)
          .orderBy('position')
          .orderBy('id')
          .execute();
  return topics.map((t): TemplateTopic => ({
    id: t.id,
    countryCode: t.country_code,
    subjectId: t.subject_id,
    grade: t.grade,
    title: t.title,
    position: t.position,
    officialRef: t.official_ref,
    createdAt: t.created_at.toISOString(),
    objectives: objectives
      .filter((o) => o.template_topic_id === t.id)
      .map((o) => ({
        id: o.id,
        title: o.title,
        description: o.description,
        position: o.position,
      })),
  }));
}

export function listTemplateTopics(
  api: ApiDeps,
  query: AdminCurriculumQuery,
): Promise<TemplateTopic[]> {
  return withServiceRole(api.db, crossFamily('admin.curriculum'), (tx) => loadTopics(tx, query));
}

async function replaceObjectives(
  tx: Tx,
  topicId: string,
  objectives: readonly { title: string; description?: string | undefined }[],
): Promise<void> {
  await tx.deleteFrom('template_objectives').where('template_topic_id', '=', topicId).execute();
  if (objectives.length === 0) return;
  await tx
    .insertInto('template_objectives')
    .values(
      objectives.map((o, i) => ({
        template_topic_id: topicId,
        title: o.title,
        description: o.description ?? null,
        position: i,
      })),
    )
    .execute();
}

function mapCurriculumError(err: unknown): never {
  if (pgErrorCode(err) === PG.foreignKeyViolation) {
    throw new AppError('VALIDATION', undefined, 'Unknown subject', [
      { path: ['subjectId'], code: 'unknown_reference' },
    ]);
  }
  throw err;
}

export async function createTemplateTopic(
  api: ApiDeps,
  admin: AdminAuth,
  body: CreateTemplateTopicRequest,
): Promise<TemplateTopic> {
  const topic = await withServiceRole(api.db, crossFamily('admin.curriculum'), async (tx) => {
    const { id } = await tx
      .insertInto('template_topics')
      .values({
        country_code: body.countryCode,
        subject_id: body.subjectId,
        grade: body.grade,
        title: body.title,
        position: body.position ?? 0,
        official_ref: body.officialRef ?? null,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
      .catch(mapCurriculumError);
    await replaceObjectives(tx, id, body.objectives);
    const [created] = await loadTopics(tx, { id });
    if (!created) throw new AppError('INTERNAL');
    return created;
  });
  api.logger.info(
    { adminId: admin.profileId, templateTopicId: topic.id },
    'template topic created',
  );
  return topic;
}

export async function updateTemplateTopic(
  api: ApiDeps,
  admin: AdminAuth,
  id: string,
  body: UpdateTemplateTopicRequest,
): Promise<TemplateTopic> {
  const topic = await withServiceRole(api.db, crossFamily('admin.curriculum'), async (tx) => {
    const patch = {
      ...(body.grade === undefined ? {} : { grade: body.grade }),
      ...(body.title === undefined ? {} : { title: body.title }),
      ...(body.position === undefined ? {} : { position: body.position }),
      ...(body.officialRef === undefined ? {} : { official_ref: body.officialRef }),
    };
    const exists = await tx
      .selectFrom('template_topics')
      .select('id')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!exists) throw new AppError('NOT_FOUND');
    if (Object.keys(patch).length > 0) {
      await tx.updateTable('template_topics').set(patch).where('id', '=', id).execute();
    }
    if (body.objectives) await replaceObjectives(tx, id, body.objectives);
    const [updated] = await loadTopics(tx, { id });
    if (!updated) throw new AppError('NOT_FOUND');
    return updated;
  });
  api.logger.info({ adminId: admin.profileId, templateTopicId: id }, 'template topic updated');
  return topic;
}

/** Student topics keep working: their template links are set null by the FKs. */
export async function deleteTemplateTopic(
  api: ApiDeps,
  admin: AdminAuth,
  id: string,
): Promise<void> {
  const res = await withServiceRole(api.db, crossFamily('admin.curriculum'), (tx) =>
    tx.deleteFrom('template_topics').where('id', '=', id).executeTakeFirst(),
  );
  if (Number(res.numDeletedRows) === 0) throw new AppError('NOT_FOUND');
  api.logger.info({ adminId: admin.profileId, templateTopicId: id }, 'template topic deleted');
}

// --- Budgets (BE-ADM-06, BE-AI-04) ----------------------------------------------------------

export async function listBudgets(
  api: ApiDeps,
  admin: AdminAuth,
  page: AdminPageQuery,
): Promise<AdminBudgetList> {
  const { offset, limit } = pageOf(page);
  const { start, end, key } = monthWindow(api.now());
  return withServiceRole(api.db, crossFamily('admin.list_budgets'), async (tx) => {
    const rows = await tx
      .selectFrom('families as f')
      .leftJoin('ai_usage as u', (j) =>
        j
          .onRef('u.family_id', '=', 'f.id')
          .on('u.created_at', '>=', start)
          .on('u.created_at', '<', end),
      )
      .select([
        'f.id',
        'f.ai_monthly_budget_usd',
        sql<string>`coalesce(sum(u.cost_usd), 0)`.as('spent'),
      ])
      .where('f.closed_at', 'is', null)
      .groupBy('f.id')
      .orderBy(
        sql`coalesce(sum(u.cost_usd), 0) / nullif(f.ai_monthly_budget_usd, 0) desc nulls first`,
      )
      .orderBy('f.id')
      .offset(offset)
      .limit(limit + 1)
      .execute();
    const visible = rows.slice(0, limit);
    await auditFamilies(
      tx,
      admin,
      'admin.list_budgets',
      'family',
      visible.map((r) => ({ familyId: r.id, entityId: r.id })),
    );
    return {
      month: key,
      budgets: visible.map((r) => {
        const state = { spentUsd: money(r.spent), budgetUsd: money(r.ai_monthly_budget_usd) };
        return {
          familyId: r.id,
          monthlyBudgetUsd: state.budgetUsd,
          spentUsd: state.spentUsd,
          level: BudgetLevel.parse(budgetLevel(state)),
        };
      }),
      nextCursor: nextCursor(offset, limit, rows.length),
    };
  });
}

export async function updateBudget(
  api: ApiDeps,
  admin: AdminAuth,
  familyId: string,
  body: UpdateBudgetRequest,
): Promise<AdminBudget> {
  const { start, end } = monthWindow(api.now());
  const result = await withServiceRole(
    api.db,
    { actor: 'admin', familyId, reason: 'admin.update_budget' },
    async (tx, scope) => {
      const fam = scope.familyId ?? '';
      const before = await tx
        .selectFrom('families')
        .select('ai_monthly_budget_usd')
        .where('id', '=', fam)
        .forUpdate()
        .executeTakeFirst();
      if (!before) throw new AppError('NOT_FOUND');
      await tx
        .updateTable('families')
        .set({ ai_monthly_budget_usd: body.monthlyBudgetUsd.toFixed(2) })
        .where('id', '=', fam)
        .execute();
      await writeAudit(tx, [
        {
          actorId: admin.profileId,
          actorRole: 'admin',
          familyId: fam,
          action: 'admin.update_budget',
          entityType: 'family',
          entityId: fam,
          metadata: {
            fromUsd: money(before.ai_monthly_budget_usd),
            toUsd: body.monthlyBudgetUsd,
          },
        },
      ]);
      const spent = await tx
        .selectFrom('ai_usage')
        .select(sql<string>`coalesce(sum(cost_usd), 0)`.as('n'))
        .where('family_id', '=', fam)
        .where('created_at', '>=', start)
        .where('created_at', '<', end)
        .executeTakeFirstOrThrow();
      const state = { spentUsd: money(spent.n), budgetUsd: body.monthlyBudgetUsd };
      return {
        familyId: fam,
        monthlyBudgetUsd: state.budgetUsd,
        spentUsd: state.spentUsd,
        level: BudgetLevel.parse(budgetLevel(state)),
      };
    },
  );
  api.logger.info({ adminId: admin.profileId, familyId }, 'family ai budget updated');
  return result;
}
