// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { CloseFamilyResponse, DataRequest, DataRequestList } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handleDeleteStudent } from '../../jobs/delete-student.ts';
import { EXPORT_FORMAT, handleExportStudent } from '../../jobs/export-student.ts';
import { handleRetentionPurge } from '../../jobs/retention-purge.ts';
import { BUCKETS } from '../../lib/storage.ts';
import {
  createStudent,
  onboardFamily,
  studentBody,
  studentTokenFor,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import {
  getObject,
  jobDeps,
  listObjects,
  PHOTO_BYTES,
  seedStudentData,
} from '../../testing/student-data.ts';
import { readZip } from '../../testing/zip.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe.skipIf(!TEST_DATABASE_URL)('Privacy: export, delete, close (§4 Privacy)', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  async function auditActions(familyId: string): Promise<string[]> {
    const rows = await h.db
      .selectFrom('audit_log')
      .select('action')
      .where('family_id', '=', familyId)
      .orderBy('id')
      .execute();
    return rows.map((r) => r.action);
  }

  it('BE-PRV-01 DB-33 BE-SAF-02 export builds a ZIP with JSON + photos, downloadable 24 h', async () => {
    const fam = await onboardFamily(h);
    const student = await createStudent(h, fam.token);
    await h.request('PUT', `/v1/students/${student.id}/pin`, {
      token: fam.token,
      body: { pin: '1234' },
    });
    const data = await seedStudentData(h, fam.familyId, student.id);
    await h.db
      .insertInto('safety_alerts')
      .values([
        {
          family_id: fam.familyId,
          student_id: student.id,
          category: 'distress',
          severity: 'high',
          excerpt: 'estoy triste',
        },
        {
          family_id: fam.familyId,
          student_id: student.id,
          category: 'abuse',
          severity: 'high',
          excerpt: 'me pegan',
        },
      ])
      .execute();

    const res = await h.request('POST', `/v1/students/${student.id}/export`, { token: fam.token });
    expect(res.status).toBe(202);
    const request = DataRequest.parse(res.body);
    expect(request).toMatchObject({ kind: 'export', status: 'pending', studentId: student.id });
    expect(request.download).toBeNull();
    expect(h.jobs.sent.at(-1)).toEqual({
      queue: 'export.student',
      data: { dataRequestId: request.id, familyId: fam.familyId },
      singletonKey: request.id,
    });

    // A second request while pending reuses the same data request.
    const again = await h.request('POST', `/v1/students/${student.id}/export`, {
      token: fam.token,
    });
    expect(DataRequest.parse(again.body).id).toBe(request.id);

    await handleExportStudent(jobDeps(h), { dataRequestId: request.id, familyId: fam.familyId });

    const done = DataRequest.parse(
      (await h.request('GET', `/v1/data-requests/${request.id}`, { token: fam.token })).body,
    );
    expect(done.status).toBe('done');
    expect(done.download).not.toBeNull();
    const expiresAt = Date.parse(done.download?.expiresAt ?? '');
    expect(expiresAt - Date.parse(done.completedAt ?? '')).toBe(24 * HOUR);

    const zip = await getObject(h, BUCKETS.exports, `${fam.familyId}/${request.id}.zip`);
    if (!zip) throw new Error('export object missing');
    const files = readZip(zip);
    expect([...(files.get(`fotos/materiales/${data.materialId}/1.jpg`) ?? [])]).toEqual([
      ...PHOTO_BYTES,
    ]);
    const doc = JSON.parse(files.get('datos.json')?.toString() ?? '{}') as {
      format: string;
      studentId: string;
      tables: Record<string, Record<string, unknown>[]>;
    };
    expect(doc.format).toBe(EXPORT_FORMAT);
    expect(doc.studentId).toBe(student.id);
    expect(doc.tables['students']).toHaveLength(1);
    expect(doc.tables['students']?.[0]).not.toHaveProperty('pin_hash');
    // DB-17: the free-text school is part of the student's data.
    expect(doc.tables['students']?.[0]).toHaveProperty('school_name');
    // DB-18: so is the free-text interest.
    expect(doc.tables['students']?.[0]).toHaveProperty('interest_other');
    expect(doc.tables['session_messages']?.[0]).toMatchObject({ content: 'hola tutor' });
    expect(doc.tables['session_messages']?.[0]).not.toHaveProperty('llm_content');
    expect(doc.tables['materials']?.[0]).toMatchObject({ extracted_text: 'texto extraído' });
    expect(doc.tables['learning_objectives']).toHaveLength(1);
    expect(doc.tables['consents']?.length).toBeGreaterThan(0);
    // BE-SAF-02 interim: the guardian's export leaves out admin-only (abuse) alerts.
    expect(doc.tables['safety_alerts']?.map((a) => a['category'])).toEqual(['distress']);
    expect(files.get('datos.json')?.toString()).not.toContain('me pegan');

    expect(await auditActions(fam.familyId)).toEqual(
      expect.arrayContaining(['export.student.requested', 'export.student']),
    );

    // Re-running the job after success does nothing (idempotent).
    await handleExportStudent(jobDeps(h), { dataRequestId: request.id, familyId: fam.familyId });

    // After 24 h the link is gone and retention.purge removes the object.
    h.clock.now += 25 * HOUR;
    const fresh = await h.tokenFor(fam.userId);
    const list = DataRequestList.parse(
      (await h.request('GET', '/v1/data-requests', { token: fresh })).body,
    );
    expect(list.dataRequests.find((d) => d.id === request.id)?.download).toBeNull();
    await handleRetentionPurge(jobDeps(h));
    expect(await getObject(h, BUCKETS.exports, `${fam.familyId}/${request.id}.zip`)).toBeNull();
    h.clock.now = Date.now();
  });

  it('BE-PRV-01 BE-PRV-04 only the family guardian can export or read its requests', async () => {
    const famA = await onboardFamily(h, 'A');
    const famB = await onboardFamily(h, 'B');
    const student = await createStudent(h, famA.token);
    expect(
      (await h.request('POST', `/v1/students/${student.id}/export`, { token: famB.token })).status,
    ).toBe(404);
    const own = DataRequest.parse(
      (await h.request('POST', `/v1/students/${student.id}/export`, { token: famA.token })).body,
    );
    expect(
      (await h.request('GET', `/v1/data-requests/${own.id}`, { token: famB.token })).status,
    ).toBe(404);
    const { token } = await studentTokenFor(h, famA, student.id);
    expect((await h.request('POST', `/v1/students/${student.id}/export`, { token })).status).toBe(
      403,
    );
    expect((await h.request('GET', '/v1/data-requests', { token })).status).toBe(403);
    expect((await h.request('GET', '/v1/data-requests')).status).toBe(401);
  });

  it('BE-PRV-02 DB-35 deleting a student removes rows, storage objects and exports', async () => {
    const fam = await onboardFamily(h);
    const student = await createStudent(h, fam.token);
    const sibling = await createStudent(h, fam.token, { displayName: 'Mateo' });
    const data = await seedStudentData(h, fam.familyId, student.id);
    const siblingData = await seedStudentData(h, fam.familyId, sibling.id);
    h.storage.put(`${BUCKETS.materials}/${data.photoPath}.extra`, PHOTO_BYTES, 'image/jpeg');

    const exportReq = DataRequest.parse(
      (await h.request('POST', `/v1/students/${student.id}/export`, { token: fam.token })).body,
    );
    await handleExportStudent(jobDeps(h), { dataRequestId: exportReq.id, familyId: fam.familyId });

    // DB-23 a stored POST /v1/students response (it names the student, student_id is null).
    await h.request('POST', '/v1/students', {
      token: fam.token,
      body: studentBody({ displayName: 'Ana' }),
      headers: { 'idempotency-key': 'student-create-0001' },
    });

    const res = await h.request('DELETE', `/v1/students/${student.id}`, { token: fam.token });
    expect(res.status).toBe(202);
    const del = DataRequest.parse(res.body);
    expect(del).toMatchObject({ kind: 'delete_student', status: 'pending' });
    expect(h.jobs.sent.at(-1)?.queue).toBe('delete.student');

    await handleDeleteStudent(jobDeps(h), { dataRequestId: del.id, familyId: fam.familyId });

    expect(
      (await h.request('GET', `/v1/students/${student.id}`, { token: fam.token })).status,
    ).toBe(404);
    for (const table of ['materials', 'material_chunks', 'topics', 'tutoring_sessions'] as const) {
      const n = await h.db
        .selectFrom(table)
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('student_id', '=', student.id)
        .executeTakeFirstOrThrow();
      expect(Number(n.n), table).toBe(0);
    }
    expect(await listObjects(h, BUCKETS.materials, `${fam.familyId}/${data.materialId}/`)).toEqual(
      [],
    );
    expect(await getObject(h, BUCKETS.exports, `${fam.familyId}/${exportReq.id}.zip`)).toBeNull();
    const idem = await h.db
      .selectFrom('api_idempotency_keys')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('family_id', '=', fam.familyId)
      .executeTakeFirstOrThrow();
    expect(Number(idem.n), 'api_idempotency_keys [DB-23]').toBe(0);
    // The sibling is untouched.
    expect(await getObject(h, BUCKETS.materials, siblingData.photoPath)).not.toBeNull();
    expect(
      (await h.request('GET', `/v1/students/${sibling.id}`, { token: fam.token })).status,
    ).toBe(200);

    const after = DataRequest.parse(
      (await h.request('GET', `/v1/data-requests/${del.id}`, { token: fam.token })).body,
    );
    expect(after).toMatchObject({ status: 'done', studentId: student.id });
    expect(await auditActions(fam.familyId)).toEqual(
      expect.arrayContaining(['delete.student.requested', 'delete.student']),
    );
    // Idempotent: a retried job after success is a no-op.
    await handleDeleteStudent(jobDeps(h), { dataRequestId: del.id, familyId: fam.familyId });
  });

  it('BE-PRV-02 another family cannot delete the student', async () => {
    const famA = await onboardFamily(h, 'A');
    const famB = await onboardFamily(h, 'B');
    const student = await createStudent(h, famA.token);
    expect(
      (await h.request('DELETE', `/v1/students/${student.id}`, { token: famB.token })).status,
    ).toBe(404);
  });

  it('BE-PRV-03 DB-30 closing the family purges it after the retention period', async () => {
    const fam = await onboardFamily(h, 'Familia Mora');
    const student = await createStudent(h, fam.token);
    const data = await seedStudentData(h, fam.familyId, student.id);

    const wrong = await h.request('POST', '/v1/families/me/close', {
      token: fam.token,
      body: { confirmFamilyName: 'Otra familia' },
    });
    expect(wrong.status).toBe(400);

    const res = await h.request('POST', '/v1/families/me/close', {
      token: fam.token,
      body: { confirmFamilyName: '  familia mora ' },
    });
    expect(res.status).toBe(202);
    const closed = CloseFamilyResponse.parse(res.body);
    expect(Date.parse(closed.purgeAfter) - Date.parse(closed.closedAt)).toBe(90 * DAY);
    expect(closed.dataRequest).toMatchObject({ kind: 'delete_family', status: 'pending' });

    // Closing again keeps the original clock and request.
    const again = CloseFamilyResponse.parse(
      (
        await h.request('POST', '/v1/families/me/close', {
          token: fam.token,
          body: { confirmFamilyName: 'Familia Mora' },
        })
      ).body,
    );
    expect(again.closedAt).toBe(closed.closedAt);
    expect(again.dataRequest.id).toBe(closed.dataRequest.id);

    h.clock.now += 89 * DAY;
    await handleRetentionPurge(jobDeps(h));
    expect(
      await h.db.selectFrom('families').select('id').where('id', '=', fam.familyId).execute(),
    ).toHaveLength(1);

    h.clock.now += 2 * DAY;
    const result = await handleRetentionPurge(jobDeps(h));
    expect(result.familiesDeleted).toBeGreaterThanOrEqual(1);
    expect(
      await h.db.selectFrom('families').select('id').where('id', '=', fam.familyId).execute(),
    ).toHaveLength(0);
    expect(
      await h.db
        .selectFrom('students')
        .select('id')
        .where('family_id', '=', fam.familyId)
        .execute(),
    ).toHaveLength(0);
    expect(await listObjects(h, BUCKETS.materials, `${fam.familyId}/`)).toEqual([]);
    expect(await getObject(h, BUCKETS.materials, data.photoPath)).toBeNull();
    expect(await auditActions(fam.familyId)).toEqual(
      expect.arrayContaining(['delete.family.requested', 'delete.family']),
    );
    h.clock.now = Date.now();
  });

  it('BE-PRV-03 only the family owner can close the family', async () => {
    const fam = await onboardFamily(h, 'Familia Solís');
    const second = await h.newUser();
    await h.db
      .insertInto('profiles')
      .values({
        auth_user_id: second.id,
        family_id: fam.familyId,
        role: 'guardian',
        display_name: 'Otro',
        email: `${second.id}@example.com`,
      })
      .execute();
    const res = await h.request('POST', '/v1/families/me/close', {
      token: second.token,
      body: { confirmFamilyName: 'Familia Solís' },
    });
    expect(res.status).toBe(403);
  });
});
