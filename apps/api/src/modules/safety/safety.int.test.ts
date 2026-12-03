// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { SafetyAlert, SafetyAlertList } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { ADMIN_ONLY_CATEGORIES as TUTOR_ADMIN_ONLY } from '../tutoring/safety.ts';
import {
  ADMIN_ONLY_CATEGORIES,
  raiseSafetyAlert,
  shouldNotifyGuardian,
} from './privileged/alerts.ts';

describe('BE-SAF-02 BE-SAF-06 guardian notification policy', () => {
  it('BE-SAF-02 self_harm/distress ≥ medium notify; any other category at high notifies', () => {
    expect(shouldNotifyGuardian('self_harm', 'medium')).toBe(true);
    expect(shouldNotifyGuardian('distress', 'medium')).toBe(true);
    expect(shouldNotifyGuardian('distress', 'low')).toBe(false);
    expect(shouldNotifyGuardian('bullying', 'medium')).toBe(false);
    expect(shouldNotifyGuardian('bullying', 'high')).toBe(true);
    expect(shouldNotifyGuardian('personal_data', 'low')).toBe(false);
  });

  it('BE-SAF-02 interim: abuse never notifies the guardian, at any severity', () => {
    expect(shouldNotifyGuardian('abuse', 'medium')).toBe(false);
    expect(shouldNotifyGuardian('abuse', 'high')).toBe(false);
    // Same rule as the inline tutor pipeline (tutoring/safety.ts).
    expect([...TUTOR_ADMIN_ONLY]).toEqual([...ADMIN_ONLY_CATEGORIES]);
  });
});

describe.skipIf(!TEST_DATABASE_URL)('BE-SAF-06 safety alerts', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  async function raise(
    fam: OnboardedFamily,
    studentId: string,
    category: 'self_harm' | 'distress' | 'bullying' | 'abuse',
    severity: 'low' | 'medium' | 'high',
  ) {
    return raiseSafetyAlert(
      h.db,
      {
        familyId: fam.familyId,
        studentId,
        sessionId: null,
        messageId: null,
        category,
        severity,
        excerpt: 'x'.repeat(400),
      },
      new Date(h.clock.now),
    );
  }

  async function notificationsFor(familyId: string) {
    return h.db
      .selectFrom('notifications')
      .select(['type', 'recipient_profile_id', 'data', 'status', 'body'])
      .where('family_id', '=', familyId)
      .execute();
  }

  it('BE-SAF-02 a protocol alert notifies every guardian once and is marked notified', async () => {
    const fam = await onboardFamily(h);
    const student = await createStudent(h, fam.token);
    const raised = await raise(fam, student.id, 'self_harm', 'high');
    expect(raised.guardiansNotified).toBe(1);

    const notes = await notificationsFor(fam.familyId);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      type: 'safety',
      recipient_profile_id: fam.profileId,
      status: 'scheduled',
      data: { alertId: raised.alertId, severity: 'high', bypassQuietHours: true },
    });
    expect(notes[0]?.body).not.toContain('xxx'); // never the excerpt

    const alerts = SafetyAlertList.parse(
      (await h.request('GET', '/v1/safety-alerts', { token: fam.token })).body,
    ).alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      id: raised.alertId,
      studentId: student.id,
      category: 'self_harm',
      status: 'guardian_notified',
    });
    expect(alerts[0]?.excerpt).toHaveLength(280);
    expect(alerts[0]?.notifiedAt).not.toBeNull();

    const audit = await h.db
      .selectFrom('audit_log')
      .select(['action', 'actor_id'])
      .where('family_id', '=', fam.familyId)
      .where('action', '=', 'read.safety_alerts')
      .execute();
    expect(audit).toEqual([{ action: 'read.safety_alerts', actor_id: fam.profileId }]);
  });

  it('BE-SAF-02 a low distress alert is stored open without a notification', async () => {
    const fam = await onboardFamily(h);
    const student = await createStudent(h, fam.token);
    const raised = await raise(fam, student.id, 'distress', 'low');
    expect(raised.guardiansNotified).toBe(0);
    expect(await notificationsFor(fam.familyId)).toHaveLength(0);
    const list = SafetyAlertList.parse(
      (await h.request('GET', '/v1/safety-alerts?status=open', { token: fam.token })).body,
    );
    expect(list.alerts.map((a) => a.id)).toEqual([raised.alertId]);
    const none = SafetyAlertList.parse(
      (await h.request('GET', '/v1/safety-alerts?status=reviewed', { token: fam.token })).body,
    );
    expect(none.alerts).toHaveLength(0);
  });

  it('BE-SAF-02 interim: an abuse alert is stored for admins only; distress still notifies', async () => {
    const fam = await onboardFamily(h);
    const student = await createStudent(h, fam.token);
    const abuse = await raise(fam, student.id, 'abuse', 'high');
    expect(abuse.guardiansNotified).toBe(0);
    expect(await notificationsFor(fam.familyId)).toHaveLength(0); // no guardian push
    const row = await h.db
      .selectFrom('safety_alerts')
      .select(['status', 'notified_at'])
      .where('id', '=', abuse.alertId)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ status: 'open', notified_at: null });

    const distress = await raise(fam, student.id, 'distress', 'medium');
    expect(distress.guardiansNotified).toBe(1);
    expect((await notificationsFor(fam.familyId)).map((n) => n.type)).toEqual(['safety']);

    const list = SafetyAlertList.parse(
      (await h.request('GET', '/v1/safety-alerts', { token: fam.token })).body,
    ).alerts;
    expect(list.map((a) => a.id)).toEqual([distress.alertId]); // abuse and its excerpt hidden
    const patch = await h.request('PATCH', `/v1/safety-alerts/${abuse.alertId}`, {
      token: fam.token,
      body: { status: 'reviewed' },
    });
    expect(patch.status).toBe(404);
    expect(patch.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
    const audit = await h.db
      .selectFrom('audit_log')
      .select('metadata')
      .where('family_id', '=', fam.familyId)
      .where('action', '=', 'read.safety_alerts')
      .executeTakeFirstOrThrow();
    expect(JSON.stringify(audit.metadata)).not.toContain(abuse.alertId);
  });

  it('BE-SAF-06 the guardian marks an alert reviewed; other families and students cannot', async () => {
    const fam = await onboardFamily(h, 'A');
    const other = await onboardFamily(h, 'B');
    const student = await createStudent(h, fam.token);
    const raised = await raise(fam, student.id, 'bullying', 'medium');

    expect(
      SafetyAlertList.parse(
        (await h.request('GET', '/v1/safety-alerts', { token: other.token })).body,
      ).alerts,
    ).toHaveLength(0);
    expect(
      (
        await h.request('PATCH', `/v1/safety-alerts/${raised.alertId}`, {
          token: other.token,
          body: { status: 'reviewed' },
        })
      ).status,
    ).toBe(404);
    const { token: studentToken } = await studentTokenFor(h, fam, student.id);
    expect((await h.request('GET', '/v1/safety-alerts', { token: studentToken })).status).toBe(403);
    expect(
      (
        await h.request('PATCH', `/v1/safety-alerts/${raised.alertId}`, {
          token: fam.token,
          body: { status: 'open' },
        })
      ).status,
    ).toBe(400);

    const res = await h.request('PATCH', `/v1/safety-alerts/${raised.alertId}`, {
      token: fam.token,
      body: { status: 'reviewed' },
    });
    expect(res.status).toBe(200);
    const alert = SafetyAlert.parse(res.body);
    expect(alert.status).toBe('reviewed');
    expect(alert.reviewedAt).not.toBeNull();
    const row = await h.db
      .selectFrom('safety_alerts')
      .select('reviewed_by')
      .where('id', '=', raised.alertId)
      .executeTakeFirstOrThrow();
    expect(row.reviewed_by).toBe(fam.profileId);
  });
});
