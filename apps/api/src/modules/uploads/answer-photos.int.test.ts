// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { UploadTicket } from '@tutoria/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { uploadsPhotoResolver } from './privileged/answer-photos.ts';

describe.skipIf(!TEST_DATABASE_URL)('BE-ING-01 BE-TUT-03 photo answers via uploads', () => {
  let h: Harness;
  let fam: OnboardedFamily;
  let sofia: string;
  let mateo: string;
  let sofiaToken: string;

  beforeAll(async () => {
    h = await createHarness();
    fam = await onboardFamily(h, 'Fotos A');
    sofia = (await createStudent(h, fam.token)).id;
    mateo = (await createStudent(h, fam.token, { displayName: 'Mateo' })).id;
    sofiaToken = (await studentTokenFor(h, fam, sofia)).token;
  });

  afterAll(async () => {
    await sql`delete from families where id = ${fam.familyId}`.execute(h.db);
    await h.close();
  });

  async function photoUpload(put: boolean): Promise<{ uploadId: string; path: string }> {
    const res = await h.request('POST', '/v1/uploads', {
      token: sofiaToken,
      body: { purpose: 'answer_photo', contentType: 'image/jpeg', sizeBytes: 1000 },
    });
    expect(res.status).toBe(201);
    const { uploadId } = UploadTicket.parse(res.body);
    const row = await h.db
      .selectFrom('uploads')
      .select(['storage_path', 'student_id', 'purpose'])
      .where('id', '=', uploadId)
      .executeTakeFirstOrThrow();
    expect(row).toMatchObject({ student_id: sofia, purpose: 'answer_photo' });
    expect(row.storage_path).toBe(`answers/${fam.familyId}/${uploadId}.jpg`);
    if (put) h.storage.put(row.storage_path, new Uint8Array(1000), 'image/jpeg');
    return { uploadId, path: row.storage_path };
  }

  it('BE-ING-01 a student uploads a photo answer and the tutor resolves a ≤ 10 min signed URL', async () => {
    const { uploadId, path } = await photoUpload(true);
    const photo = await h.api.photos.resolve({
      familyId: fam.familyId,
      studentId: sofia,
      uploadId,
    });
    expect(photo).toEqual({ url: expect.stringContaining(path) as unknown, path });
    expect(h.storage.signedReads.at(-1)?.expiresInSeconds).toBeLessThanOrEqual(600);
  });

  it('BE-TUT-03 a photo of a sibling, of another family or not uploaded yet does not resolve', async () => {
    const { uploadId } = await photoUpload(true);
    const resolver = uploadsPhotoResolver(h.db, h.storage, 'grader');
    expect(await resolver.resolve({ familyId: fam.familyId, studentId: mateo, uploadId })).toBe(
      null,
    );
    expect(
      await resolver.resolve({ familyId: crypto.randomUUID(), studentId: sofia, uploadId }),
    ).toBe(null);
    const missing = await photoUpload(false);
    expect(
      await resolver.resolve({
        familyId: fam.familyId,
        studentId: sofia,
        uploadId: missing.uploadId,
      }),
    ).toBe(null);
  });

  it('BE-ING-01 a photo answer cannot be attached to a material', async () => {
    const { uploadId } = await photoUpload(true);
    const res = await h.request('POST', '/v1/materials', {
      token: sofiaToken,
      body: { studentId: sofia, uploadIds: [uploadId] },
    });
    expect(res.status).toBe(400);
  });

  it('BE-ING-01 a guardian must name the student of a photo answer', async () => {
    const res = await h.request('POST', '/v1/uploads', {
      token: fam.token,
      body: { purpose: 'answer_photo', contentType: 'image/png', sizeBytes: 10 },
    });
    expect(res.status).toBe(400);
  });
});
