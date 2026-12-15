// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { MeResponse, Student, StudentList } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStudent,
  onboardFamily,
  studentBody,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

describe.skipIf(!TEST_DATABASE_URL)('BE-AUTH-02 / BE-AUTH-03 students', () => {
  let h: Harness;
  let famA: OnboardedFamily;
  let famB: OnboardedFamily;

  beforeAll(async () => {
    h = await createHarness();
    famA = await onboardFamily(h, 'A');
    famB = await onboardFamily(h, 'B');
  });
  afterAll(async () => {
    await h.close();
  });

  it('BE-AUTH-02 creates a student with its consents and subjects in one transaction', async () => {
    const subject = await h.db
      .insertInto('subjects')
      .values({ code: `math-${famA.familyId}`, name_es: 'Matemáticas', name_en: 'Math' })
      .returning('id')
      .executeTakeFirstOrThrow();
    try {
      const res = await h.request('POST', '/v1/students', {
        token: famA.token,
        body: studentBody({ subjectIds: [subject.id], weeklyGoalMinutes: 120 }),
      });
      expect(res.status).toBe(201);
      const s = Student.parse(res.body);
      expect(s).toMatchObject({
        displayName: 'Sofía',
        birthDate: '2016-03-01',
        grade: 4,
        level: 'primary',
        avatar: 'avatar-03',
        interests: ['soccer'],
        preferences: { moreVisual: true },
        primaryLanguage: 'es',
        weeklyGoalMinutes: 120,
        subjectIds: [subject.id],
        hasPin: false,
        schoolId: null,
      });
      const consents = await h.db
        .selectFrom('consents')
        .select(['consent_type', 'granted', 'granted_by'])
        .where('student_id', '=', s.id)
        .orderBy('consent_type')
        .execute();
      expect(consents).toEqual([
        { consent_type: 'minor_profile', granted: true, granted_by: famA.profileId },
        { consent_type: 'ai_processing', granted: true, granted_by: famA.profileId },
      ]);
    } finally {
      await h.db.deleteFrom('student_subjects').where('subject_id', '=', subject.id).execute();
      await h.db.deleteFrom('subjects').where('id', '=', subject.id).execute();
    }
  });

  it('BE-AUTH-02 without minor_profile granted is CONSENT_REQUIRED and nothing is written', async () => {
    const before = (await h.request('GET', '/v1/students', { token: famB.token })).body;
    for (const consents of [
      [{ type: 'ai_processing', version: '1.0', granted: true }],
      [{ type: 'minor_profile', version: '1.0', granted: false }],
    ]) {
      const res = await h.request('POST', '/v1/students', {
        token: famB.token,
        body: studentBody({ consents }),
      });
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({
        error: { code: 'CONSENT_REQUIRED', details: { consent: 'minor_profile' } },
      });
    }
    expect((await h.request('GET', '/v1/students', { token: famB.token })).body).toEqual(before);
  });

  it('BE-AUTH-02 records ai_processing only when present', async () => {
    const s = await createStudent(h, famB.token, {
      displayName: 'Mateo',
      consents: [{ type: 'minor_profile', version: '1.0', granted: true }],
    });
    const types = await h.db
      .selectFrom('consents')
      .select('consent_type')
      .where('student_id', '=', s.id)
      .execute();
    expect(types.map((t) => t.consent_type)).toEqual(['minor_profile']);
  });

  it.each([
    ['avatar not in AVATAR_IDS', { avatar: 'https://example.com/face.jpg' }],
    ['grade out of range', { grade: 14 }],
    ['unknown school', { schoolId: '00000000-0000-0000-0000-00000000dead' }],
    ['unknown subject', { subjectIds: ['00000000-0000-0000-0000-00000000dead'] }],
    [
      'outdated consent version',
      { consents: [{ type: 'minor_profile', version: '0.1', granted: true }] },
    ],
    ['extra field', { surname: 'Rojas' }],
    ['no interests', { interests: [] }],
    ['interest not in INTEREST_IDS', { interests: ['fútbol'] }],
    ['more than 3 interests', { interests: ['soccer', 'space', 'art', 'dance'] }],
    ['duplicate interests', { interests: ['soccer', 'soccer'] }],
    ['interestOther over 40 chars', { interestOther: 'x'.repeat(41) }],
  ])('BE-AUTH-02 rejects %s with VALIDATION', async (_name, overrides) => {
    const res = await h.request('POST', '/v1/students', {
      token: famA.token,
      body: studentBody(overrides),
    });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'VALIDATION' } });
  });

  it('BE-AUTH-02 M01-R05 DB-18 stores interests and interestOther; PATCH replaces and clears', async () => {
    const s = await createStudent(h, famA.token, {
      displayName: 'Ana',
      interests: ['dinosaurs', 'space'],
      interestOther: ' volcanes ',
    });
    expect(s).toMatchObject({ interests: ['dinosaurs', 'space'], interestOther: 'volcanes' });
    const patched = await h.request('PATCH', `/v1/students/${s.id}`, {
      token: famA.token,
      body: { interests: ['music'], interestOther: null },
    });
    expect(patched.status).toBe(200);
    expect(Student.parse(patched.body)).toMatchObject({
      interests: ['music'],
      interestOther: null,
    });
    // The DB check rejects unknown ids and more than 3 even without the API (DB-18).
    for (const interests of [['fútbol'], ['soccer', 'space', 'art', 'dance']]) {
      await expect(
        h.db.updateTable('students').set({ interests }).where('id', '=', s.id).execute(),
      ).rejects.toThrow(/students_interests_known/);
    }
    await expect(
      h.db.updateTable('students').set({ interest_other: '' }).where('id', '=', s.id).execute(),
    ).rejects.toThrow(/students_interest_other_length/);
  });

  it('DB-01 family isolation: lists, reads and writes only own students', async () => {
    const a = await createStudent(h, famA.token, { displayName: 'Lucía' });
    const listB = StudentList.parse(
      (await h.request('GET', '/v1/students', { token: famB.token })).body,
    );
    expect(listB.students.map((s) => s.id)).not.toContain(a.id);
    expect((await h.request('GET', `/v1/students/${a.id}`, { token: famB.token })).status).toBe(
      404,
    );
    const patch = await h.request('PATCH', `/v1/students/${a.id}`, {
      token: famB.token,
      body: { displayName: 'Hack' },
    });
    expect(patch.status).toBe(404);
    const pin = await h.request('PUT', `/v1/students/${a.id}/pin`, {
      token: famB.token,
      body: { pin: '1234' },
    });
    expect(pin.status).toBe(404);
    const unchanged = Student.parse(
      (await h.request('GET', `/v1/students/${a.id}`, { token: famA.token })).body,
    );
    expect(unchanged.displayName).toBe('Lucía');
    expect(unchanged.hasPin).toBe(false);
    expect((await h.request('GET', '/v1/students/not-a-uuid', { token: famA.token })).status).toBe(
      404,
    );
  });

  it('BE-AUTH-02 PATCH updates fields and keeps the rest', async () => {
    const s = await createStudent(h, famA.token, { displayName: 'Ana' });
    const res = await h.request('PATCH', `/v1/students/${s.id}`, {
      token: famA.token,
      body: {
        displayName: 'Anita',
        grade: 5,
        avatar: 'avatar-12',
        preferences: { shortSessions: true },
      },
    });
    expect(res.status).toBe(200);
    expect(Student.parse(res.body)).toMatchObject({
      id: s.id,
      displayName: 'Anita',
      grade: 5,
      avatar: 'avatar-12',
      preferences: { shortSessions: true },
      birthDate: '2016-03-01',
    });
    const bad = await h.request('PATCH', `/v1/students/${s.id}`, {
      token: famA.token,
      body: { avatar: 'nope' },
    });
    expect(bad.status).toBe(400);
  });

  it('BE-AUTH-03 sets an argon2id PIN and clears that student’s lockouts', async () => {
    const s = await createStudent(h, famA.token, { displayName: 'Pin' });
    const device = await h.db
      .insertInto('devices')
      .values({
        family_id: famA.familyId,
        paired_by: famA.profileId,
        name: 'T',
        platform: 'ios',
        refresh_token_hash: 'x',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await h.db
      .insertInto('pin_attempts')
      .values({
        family_id: famA.familyId,
        device_id: device.id,
        subject_kind: 'student',
        subject_id: s.id,
        failed_count: 5,
        locked_until: new Date(Date.now() + 600_000),
      })
      .execute();

    for (const pin of ['123', '1234567', 'abcd']) {
      const bad = await h.request('PUT', `/v1/students/${s.id}/pin`, {
        token: famA.token,
        body: { pin },
      });
      expect(bad.status).toBe(400);
    }
    const res = await h.request('PUT', `/v1/students/${s.id}/pin`, {
      token: famA.token,
      body: { pin: '482915' },
    });
    expect(res.status).toBe(204);
    const row = await h.db
      .selectFrom('students')
      .select('pin_hash')
      .where('id', '=', s.id)
      .executeTakeFirstOrThrow();
    expect(row.pin_hash?.startsWith('$argon2id$')).toBe(true);
    const attempts = await h.db
      .selectFrom('pin_attempts')
      .select('id')
      .where('subject_id', '=', s.id)
      .execute();
    expect(attempts).toEqual([]);
    const after = Student.parse(
      (await h.request('GET', `/v1/students/${s.id}`, { token: famA.token })).body,
    );
    expect(after.hasPin).toBe(true);
    expect(JSON.stringify(after)).not.toContain('argon2');
    expect(h.logs.join('')).not.toContain('482915');
  });

  it('BE-AUTH-02 BE-AUTH-03 an optional pin is stored with the student in one request', async () => {
    const res = await h.request('POST', '/v1/students', {
      token: famA.token,
      body: studentBody({ displayName: 'Con PIN', pin: '739154' }),
    });
    expect(res.status).toBe(201);
    const s = Student.parse(res.body);
    expect(s.hasPin).toBe(true);
    const row = await h.db
      .selectFrom('students')
      .select('pin_hash')
      .where('id', '=', s.id)
      .executeTakeFirstOrThrow();
    expect(row.pin_hash?.startsWith('$argon2id$')).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('argon2');
    expect(h.logs.join('')).not.toContain('739154');

    // A bad PIN rejects the whole request: no student without its PIN.
    const before = StudentList.parse(
      (await h.request('GET', '/v1/students', { token: famA.token })).body,
    ).students.length;
    const bad = await h.request('POST', '/v1/students', {
      token: famA.token,
      body: studentBody({ displayName: 'Mal PIN', pin: '12' }),
    });
    expect(bad.status).toBe(400);
    const after = StudentList.parse(
      (await h.request('GET', '/v1/students', { token: famA.token })).body,
    ).students.length;
    expect(after).toBe(before);
  });

  it('DB-17 BE-AUTH-02 schoolName is a free-text fallback; schoolId and schoolName exclude each other', async () => {
    const school = await h.db
      .insertInto('schools')
      .values({ name: `Escuela Test ${famA.familyId}` })
      .returning('id')
      .executeTakeFirstOrThrow();
    try {
      const typed = await createStudent(h, famA.token, {
        displayName: 'Texto',
        schoolName: 'Escuela Los Ángeles',
      });
      expect(typed).toMatchObject({ schoolId: null, schoolName: 'Escuela Los Ángeles' });

      // Picking a catalog school clears the typed name.
      const picked = await h.request('PATCH', `/v1/students/${typed.id}`, {
        token: famA.token,
        body: { schoolId: school.id },
      });
      expect(picked.status).toBe(200);
      expect(Student.parse(picked.body)).toMatchObject({ schoolId: school.id, schoolName: null });

      // Typing a name clears the catalog school.
      const retyped = await h.request('PATCH', `/v1/students/${typed.id}`, {
        token: famA.token,
        body: { schoolName: 'Otra escuela' },
      });
      expect(Student.parse(retyped.body)).toMatchObject({
        schoolId: null,
        schoolName: 'Otra escuela',
      });

      for (const [method, path] of [
        ['POST', '/v1/students'],
        ['PATCH', `/v1/students/${typed.id}`],
      ] as const) {
        const both = await h.request(method, path, {
          token: famA.token,
          body:
            method === 'POST'
              ? studentBody({ schoolId: school.id, schoolName: 'X' })
              : { schoolId: school.id, schoolName: 'X' },
        });
        expect(both.status).toBe(400);
        expect(both.body).toMatchObject({ error: { code: 'VALIDATION' } });
      }
    } finally {
      await h.db.deleteFrom('schools').where('id', '=', school.id).execute();
    }
  });

  it('DB-01 sibling isolation: a student token cannot manage students and sees only itself', async () => {
    const s1 = await createStudent(h, famA.token, { displayName: 'Uno' });
    await createStudent(h, famA.token, { displayName: 'Dos' });
    const { token } = await studentTokenFor(h, famA, s1.id);
    expect((await h.request('GET', '/v1/students', { token })).status).toBe(403);
    expect((await h.request('POST', '/v1/students', { token, body: studentBody() })).status).toBe(
      403,
    );
    const me = MeResponse.parse((await h.request('GET', '/v1/me', { token })).body);
    expect(me.kind).toBe('student');
    if (me.kind === 'student') {
      expect(me.student.id).toBe(s1.id);
      expect(me.pendingConsents).toEqual([]);
    }
  });
});
