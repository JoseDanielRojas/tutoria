// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { SubjectCatalogResponse } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

// Seeded by migration 20261204000100_subjects_catalog.sql in every environment.
const SEEDED = ['english', 'french', 'math', 'science', 'social_studies', 'spanish'];

describe.skipIf(!TEST_DATABASE_URL)('BE-AUTH-14 subject catalog', () => {
  let h: Harness;
  let fam: OnboardedFamily;

  beforeAll(async () => {
    h = await createHarness();
    fam = await onboardFamily(h, 'Catalogo');
  });
  afterAll(async () => {
    await h.close();
  });

  it('BE-AUTH-14 a guardian gets every global subject, ordered by Spanish name', async () => {
    const res = await h.request('GET', '/v1/subjects', { token: fam.token });
    expect(res.status).toBe(200);
    const { subjects } = SubjectCatalogResponse.parse(res.body);
    expect(subjects.map((s) => s.code)).toEqual(expect.arrayContaining(SEEDED));
    // Other suites add their own subjects; the seeded six keep their relative order.
    expect(subjects.map((s) => s.code).filter((c) => SEEDED.includes(c))).toEqual([
      'science',
      'spanish',
      'social_studies',
      'french',
      'english',
      'math',
    ]);
    const math = subjects.find((s) => s.code === 'math');
    expect(math).toMatchObject({ nameEs: 'Matemáticas', nameEn: 'Math', isLanguage: false });
    expect(subjects.find((s) => s.code === 'english')?.isLanguage).toBe(true);
  });

  it('BE-AUTH-14 catalog ids are accepted as subjectIds by POST /v1/students', async () => {
    const { subjects } = SubjectCatalogResponse.parse(
      (await h.request('GET', '/v1/subjects', { token: fam.token })).body,
    );
    const subjectIds = subjects.slice(0, 2).map((s) => s.id);
    const student = await createStudent(h, fam.token, { subjectIds });
    expect([...student.subjectIds].sort()).toEqual([...subjectIds].sort());
  });

  it('BE-AUTH-14 a student can read it; no token is 401', async () => {
    const s = await createStudent(h, fam.token, { displayName: 'Est' });
    const { token } = await studentTokenFor(h, fam, s.id);
    const res = await h.request('GET', '/v1/subjects', { token });
    expect(res.status).toBe(200);
    expect(SubjectCatalogResponse.parse(res.body).subjects.length).toBeGreaterThanOrEqual(6);
    expect((await h.request('GET', '/v1/subjects')).status).toBe(401);
  });
});
