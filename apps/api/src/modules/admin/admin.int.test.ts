// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import {
  AdminBudget,
  AdminBudgetList,
  AdminFamilyDetail,
  AdminFamilyList,
  AdminSafetyAlertDetail,
  AdminSafetyAlertList,
  AdminUsage,
  TemplateTopic,
  TemplateTopicList,
} from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudent, onboardFamily, type OnboardedFamily } from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { createSubject } from '../../testing/student-data.ts';
import { raiseSafetyAlert } from '../safety/privileged/alerts.ts';

describe.skipIf(!TEST_DATABASE_URL)('M12 admin API', () => {
  let h: Harness;
  let admin: { id: string; token: string; profileId: string };
  let fam: OnboardedFamily;
  let studentId: string;

  beforeAll(async () => {
    h = await createHarness();
    const user = await h.newUser();
    const profile = await h.db
      .insertInto('profiles')
      .values({
        auth_user_id: user.id,
        family_id: null,
        role: 'admin',
        display_name: 'Admin',
        email: `${user.id}@example.com`,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    admin = { ...user, profileId: profile.id };
    fam = await onboardFamily(h, 'Familia Admin Test');
    studentId = (await createStudent(h, fam.token)).id;
  });
  afterAll(async () => {
    await h.db.deleteFrom('profiles').where('id', '=', admin.profileId).execute();
    await h.close();
  });

  async function adminAudit(action: string, familyId = fam.familyId) {
    return h.db
      .selectFrom('audit_log')
      .select(['actor_id', 'actor_role', 'entity_id'])
      .where('family_id', '=', familyId)
      .where('action', '=', action)
      .execute();
  }

  it('BE-ADM-01 guardians, students and anonymous callers are rejected', async () => {
    for (const path of [
      '/v1/admin/families',
      '/v1/admin/usage?from=2026-12-01&to=2026-12-31',
      '/v1/admin/safety-alerts',
      '/v1/admin/curriculum',
      '/v1/admin/budgets',
    ]) {
      expect((await h.request('GET', path, { token: fam.token })).status, path).toBe(403);
      expect((await h.request('GET', path)).status, path).toBe(401);
    }
  });

  it('BE-ADM-02 DB-33 families list and detail write audit_log per family', async () => {
    let cursor: string | null = null;
    let found = false;
    do {
      const page: AdminFamilyList = AdminFamilyList.parse(
        (
          await h.request(
            'GET',
            `/v1/admin/families?limit=100${cursor ? `&cursor=${cursor}` : ''}`,
            {
              token: admin.token,
            },
          )
        ).body,
      );
      found ||= page.families.some((f) => f.id === fam.familyId && f.studentCount === 1);
      cursor = page.nextCursor;
    } while (cursor !== null && !found);
    expect(found).toBe(true);
    expect(await adminAudit('admin.list_families')).toEqual([
      { actor_id: admin.profileId, actor_role: 'admin', entity_id: fam.familyId },
    ]);

    const detail = AdminFamilyDetail.parse(
      (await h.request('GET', `/v1/admin/families/${fam.familyId}`, { token: admin.token })).body,
    );
    expect(detail.guardians.map((g) => g.id)).toEqual([fam.profileId]);
    expect(detail.students.map((s) => s.id)).toEqual([studentId]);
    expect(await adminAudit('admin.view_family')).toHaveLength(1);

    expect(
      (
        await h.request('GET', `/v1/admin/families/00000000-0000-0000-0000-000000000000`, {
          token: admin.token,
        })
      ).status,
    ).toBe(404);
  });

  it('BE-ADM-03 usage aggregates by day, model, feature and family', async () => {
    const at = new Date(h.clock.now);
    const day = at.toISOString().slice(0, 10);
    await h.db
      .insertInto('ai_usage')
      .values([
        {
          family_id: fam.familyId,
          student_id: studentId,
          feature: 'tutor_turn',
          model: 'm-a',
          input_tokens: 100,
          output_tokens: 10,
          cost_usd: '0.5',
          created_at: at,
        },
        {
          family_id: fam.familyId,
          student_id: studentId,
          feature: 'extract',
          model: 'm-b',
          input_tokens: 50,
          output_tokens: 5,
          cost_usd: '0.25',
          created_at: at,
        },
      ])
      .execute();
    const usage = AdminUsage.parse(
      (
        await h.request('GET', `/v1/admin/usage?from=${day}&to=${day}&familyId=${fam.familyId}`, {
          token: admin.token,
        })
      ).body,
    );
    expect(usage.totalUsd).toBe(0.75);
    expect(usage.calls).toBe(2);
    expect(usage.byDay).toEqual([{ day, costUsd: 0.75, calls: 2 }]);
    expect(usage.byModel.map((m) => m.model)).toEqual(['m-a', 'm-b']);
    expect(usage.byFeature.find((f) => f.feature === 'extract')?.costUsd).toBe(0.25);
    expect(usage.topFamilies).toEqual([{ familyId: fam.familyId, costUsd: 0.75, calls: 2 }]);
    expect(await adminAudit('admin.view_usage')).toHaveLength(1);
    expect(
      (
        await h.request('GET', `/v1/admin/usage?from=2026-12-31&to=2026-12-01`, {
          token: admin.token,
        })
      ).status,
    ).toBe(400);
  });

  it('BE-ADM-04 FE-ADM-04 BE-SAF-02 the queue hides excerpts, shows abuse first; opening one is logged', async () => {
    const raised = await raiseSafetyAlert(
      h.db,
      {
        familyId: fam.familyId,
        studentId,
        sessionId: null,
        messageId: null,
        category: 'abuse',
        severity: 'medium',
        excerpt: 'fragmento',
      },
      new Date(h.clock.now),
    );
    const list = AdminSafetyAlertList.parse(
      (
        await h.request('GET', '/v1/admin/safety-alerts?limit=100', {
          token: admin.token,
        })
      ).body,
    );
    // BE-SAF-02 interim: abuse is admin-only (never notified) and leads the admin queue.
    expect(raised.guardiansNotified).toBe(0);
    const urgent = list.alerts.map((a) => a.category === 'abuse' && a.status !== 'reviewed');
    expect(urgent).toEqual([...urgent].sort((a, b) => Number(b) - Number(a)));
    const row = list.alerts.find((a) => a.id === raised.alertId);
    expect(row).toMatchObject({ familyId: fam.familyId, category: 'abuse', status: 'open' });
    expect(row).not.toHaveProperty('excerpt');

    const detail = AdminSafetyAlertDetail.parse(
      (await h.request('GET', `/v1/admin/safety-alerts/${raised.alertId}`, { token: admin.token }))
        .body,
    );
    expect(detail.excerpt).toBe('fragmento');
    expect(await adminAudit('admin.view_safety_alert_excerpt')).toEqual([
      { actor_id: admin.profileId, actor_role: 'admin', entity_id: raised.alertId },
    ]);

    const reviewed = await h.request('PATCH', `/v1/admin/safety-alerts/${raised.alertId}`, {
      token: admin.token,
      body: { status: 'reviewed' },
    });
    expect(reviewed.status).toBe(200);
    expect((reviewed.body as { status: string }).status).toBe('reviewed');
  });

  it('BE-ADM-05 curriculum templates CRUD', async () => {
    const subjectId = await createSubject(h);
    const created = await h.request('POST', '/v1/admin/curriculum/topics', {
      token: admin.token,
      body: {
        subjectId,
        grade: 4,
        title: 'Fracciones',
        objectives: [{ title: 'Sumar' }, { title: 'Restar', description: 'Con igual denominador' }],
      },
    });
    expect(created.status).toBe(201);
    const topic = TemplateTopic.parse(created.body);
    expect(topic).toMatchObject({ countryCode: 'CR', grade: 4 });
    expect(topic.objectives.map((o) => [o.title, o.position])).toEqual([
      ['Sumar', 0],
      ['Restar', 1],
    ]);

    const updated = TemplateTopic.parse(
      (
        await h.request('PATCH', `/v1/admin/curriculum/topics/${topic.id}`, {
          token: admin.token,
          body: { title: 'Fracciones propias', objectives: [{ title: 'Comparar' }] },
        })
      ).body,
    );
    expect(updated.title).toBe('Fracciones propias');
    expect(updated.objectives.map((o) => o.title)).toEqual(['Comparar']);

    const list = TemplateTopicList.parse(
      (
        await h.request('GET', `/v1/admin/curriculum?subjectId=${subjectId}&grade=4`, {
          token: admin.token,
        })
      ).body,
    );
    expect(list.topics.map((t) => t.id)).toEqual([topic.id]);

    expect(
      (
        await h.request('POST', '/v1/admin/curriculum/topics', {
          token: admin.token,
          body: { subjectId: '00000000-0000-0000-0000-000000000000', grade: 4, title: 'x' },
        })
      ).status,
    ).toBe(400);
    expect(
      (await h.request('DELETE', `/v1/admin/curriculum/topics/${topic.id}`, { token: admin.token }))
        .status,
    ).toBe(204);
    expect(
      (await h.request('DELETE', `/v1/admin/curriculum/topics/${topic.id}`, { token: admin.token }))
        .status,
    ).toBe(404);
  });

  it('BE-ADM-06 BE-AI-04 budgets list and update (audited)', async () => {
    const res = await h.request('PUT', `/v1/admin/budgets/${fam.familyId}`, {
      token: admin.token,
      body: { monthlyBudgetUsd: 0.9 },
    });
    expect(res.status).toBe(200);
    const budget = AdminBudget.parse(res.body);
    expect(budget).toMatchObject({
      familyId: fam.familyId,
      monthlyBudgetUsd: 0.9,
      level: 'warning',
    });
    expect(await adminAudit('admin.update_budget')).toHaveLength(1);

    let cursor: string | null = null;
    let row: AdminBudget | undefined;
    do {
      const page: AdminBudgetList = AdminBudgetList.parse(
        (
          await h.request(
            'GET',
            `/v1/admin/budgets?limit=100${cursor ? `&cursor=${cursor}` : ''}`,
            {
              token: admin.token,
            },
          )
        ).body,
      );
      row = page.budgets.find((b) => b.familyId === fam.familyId);
      cursor = page.nextCursor;
    } while (!row && cursor !== null);
    expect(row).toMatchObject({ spentUsd: 0.75, level: 'warning' });
    expect(
      (
        await h.request('PUT', `/v1/admin/budgets/${fam.familyId}`, {
          token: admin.token,
          body: { monthlyBudgetUsd: -1 },
        })
      ).status,
    ).toBe(400);
  });
});
