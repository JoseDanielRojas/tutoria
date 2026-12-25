import {
  SafetyAlertStatus,
  SafetyCategory,
  SafetySeverity,
  type SafetyAlert,
  type SafetyAlertQuery,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { auditGuardianRead } from '../privacy/privileged/requests.ts';
import { ADMIN_ONLY_CATEGORY_LIST } from '../../lib/safety-policy.ts';

const COLUMNS = [
  'id',
  'student_id',
  'session_id',
  'category',
  'severity',
  'status',
  'excerpt',
  'notified_at',
  'reviewed_at',
  'created_at',
] as const;

interface AlertRow {
  id: string;
  student_id: string;
  session_id: string | null;
  category: string;
  severity: string;
  status: string;
  excerpt: string;
  notified_at: Date | null;
  reviewed_at: Date | null;
  created_at: Date;
}

function toAlert(r: AlertRow): SafetyAlert {
  return {
    id: r.id,
    studentId: r.student_id,
    sessionId: r.session_id,
    // Rows are written only by raiseSafetyAlert with contract values.
    category: SafetyCategory.parse(r.category),
    severity: SafetySeverity.parse(r.severity),
    status: SafetyAlertStatus.parse(r.status),
    excerpt: r.excerpt,
    notifiedAt: r.notified_at?.toISOString() ?? null,
    reviewedAt: r.reviewed_at?.toISOString() ?? null,
    createdAt: r.created_at.toISOString(),
  };
}

/**
 * `GET /v1/safety-alerts` [BE-SAF-06]: the family's alerts (RLS) except admin-only categories
 * (BE-SAF-02 interim), newest first. Excerpts are
 * fragments of the child's messages, so the read is audit logged (BE-SAF-05, DB-33).
 */
export async function listSafetyAlerts(
  api: ApiDeps,
  auth: GuardianAuth,
  query: SafetyAlertQuery,
): Promise<SafetyAlert[]> {
  const rows = await withUserContext(api.db, auth.claims, (tx) => {
    // BE-SAF-02 interim: admin-only categories (`abuse`) never reach guardians (RLS agrees).
    let q = tx
      .selectFrom('safety_alerts')
      .select(COLUMNS)
      .where('category', 'not in', ADMIN_ONLY_CATEGORY_LIST);
    if (query.status) q = q.where('status', '=', query.status);
    if (query.studentId) q = q.where('student_id', '=', query.studentId);
    return q.orderBy('created_at', 'desc').orderBy('id').limit(100).execute();
  });
  if (rows.length > 0) {
    await auditGuardianRead(api.db, auth.familyId, [
      {
        actorId: auth.profileId,
        action: 'read.safety_alerts',
        entityType: 'safety_alert',
        entityId: null,
        metadata: { alertIds: rows.map((r) => r.id) },
      },
    ]);
  }
  return rows.map(toAlert);
}

/** `PATCH /v1/safety-alerts/:id {status:'reviewed'}` [BE-SAF-06]. Idempotent. */
export async function reviewSafetyAlert(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
): Promise<SafetyAlert> {
  const now = api.now();
  const row = await withUserContext(api.db, auth.claims, async (tx) => {
    const current = await tx
      .selectFrom('safety_alerts')
      .select(COLUMNS)
      .where('id', '=', id)
      .where('category', 'not in', ADMIN_ONLY_CATEGORY_LIST) // BE-SAF-02 interim: NOT_FOUND
      .executeTakeFirst();
    if (!current || current.status === 'reviewed') return current;
    return tx
      .updateTable('safety_alerts')
      .set({ status: 'reviewed', reviewed_by: auth.profileId, reviewed_at: now })
      .where('id', '=', id)
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
  });
  if (!row) throw new AppError('NOT_FOUND');
  api.logger.info({ familyId: auth.familyId, alertId: id }, 'safety alert reviewed');
  return toAlert(row);
}
