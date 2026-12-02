// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { SchoolSearchResponse } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

describe.skipIf(!TEST_DATABASE_URL)('BE-AUTH-13 school search', () => {
  let h: Harness;
  let fam: OnboardedFamily;
  // A tag unique to this run keeps the catalog rows apart from other tests.
  const tag = `zq${Date.now().toString(36)}`;
  const ids: string[] = [];

  const search = (q: string, token = fam.token) =>
    h.request('GET', `/v1/schools?q=${encodeURIComponent(q)}`, { token });

  beforeAll(async () => {
    h = await createHarness();
    fam = await onboardFamily(h);
    const rows = await h.db
      .insertInto('schools')
      .values([
        { name: `Liceo de Heredia ${tag}`, country_code: 'CR' },
        { name: `Escuela Ángeles ${tag}`, country_code: 'CR' },
        { name: `${tag} Colegio Científico`, country_code: 'CR' },
        { name: `Liceo Panamá ${tag}`, country_code: 'PA' },
        ...Array.from({ length: 25 }, (_, i) => ({
          name: `Bulk ${tag} ${String(i).padStart(2, '0')}`,
          country_code: 'CR',
        })),
      ])
      .returning('id')
      .execute();
    ids.push(...rows.map((r) => r.id));
  });
  afterAll(async () => {
    if (ids.length > 0) await h.db.deleteFrom('schools').where('id', 'in', ids).execute();
    await h.close();
  });

  it('BE-AUTH-13 matches case- and accent-insensitively within the family country', async () => {
    const res = await search(`angeles ${tag.toUpperCase()}`);
    expect(res.status).toBe(200);
    expect(SchoolSearchResponse.parse(res.body).schools.map((s) => s.name)).toEqual([
      `Escuela Ángeles ${tag}`,
    ]);

    const liceo = SchoolSearchResponse.parse((await search(`liceo de heredia ${tag}`)).body);
    expect(liceo.schools.map((s) => s.name)).toEqual([`Liceo de Heredia ${tag}`]);
    // Another country's school is not offered to a CR family.
    const pa = SchoolSearchResponse.parse((await search(`panama ${tag}`)).body);
    expect(pa.schools).toEqual([]);
  });

  it('BE-AUTH-13 returns at most 20, prefix matches first', async () => {
    const res = SchoolSearchResponse.parse((await search(tag)).body);
    expect(res.schools).toHaveLength(20);
    expect(res.schools[0]?.name).toBe(`${tag} Colegio Científico`);
  });

  it('BE-AUTH-13 treats % and _ literally and validates q', async () => {
    expect(SchoolSearchResponse.parse((await search('%%')).body).schools).toEqual([]);
    expect(SchoolSearchResponse.parse((await search('__')).body).schools).toEqual([]);
    expect((await search('a')).status).toBe(400);
    expect((await h.request('GET', '/v1/schools', { token: fam.token })).status).toBe(400);
  });

  it('BE-AUTH-13 guardians only', async () => {
    expect((await h.request('GET', `/v1/schools?q=${tag}`)).status).toBe(401);
    const s = await createStudent(h, fam.token, { displayName: 'Est' });
    const { token } = await studentTokenFor(h, fam, s.id);
    expect((await search(tag, token)).status).toBe(403);
  });
});
