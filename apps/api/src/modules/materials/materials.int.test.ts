// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { randomUUID } from 'node:crypto';
import { TransportError } from '@tutoria/ai';
import {
  ConfirmMaterialResponse,
  Material,
  MaterialList,
  UploadTicket,
  type MaterialContentType,
} from '@tutoria/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runMaterialEmbed } from '../../jobs/material-embed.ts';
import { runMaterialExtract } from '../../jobs/material-extract.ts';
import { runMaterialSweep } from '../../jobs/material-sweep.ts';
import { QUEUES } from '../../lib/jobs.ts';
import { fakeJobDeps, jsonMessage, type AiTask, type FakeAi } from '../../testing/ai.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

const ATTEMPT = { retryCount: 0, retryLimit: 3 };
const LAST_ATTEMPT = { retryCount: 3, retryLimit: 3 };

function extraction(overrides: Record<string, unknown> = {}) {
  return {
    text: 'Una fracción representa partes de un todo.\n\nFracciones equivalentes: 1/2 = 2/4.',
    legibility: 0.92,
    language: 'es',
    subjectGuess: null,
    topicGuess: 'Fracciones equivalentes',
    objectives: [
      { title: 'Identificar fracciones equivalentes' },
      { title: 'Comparar fracciones' },
      { title: 'Simplificar fracciones' },
    ],
    warnings: [],
    ...overrides,
  };
}

describe.skipIf(!TEST_DATABASE_URL)('BE-ING uploads, materials and ingestion jobs', () => {
  let h: Harness;
  let fam: OnboardedFamily;
  let other: OnboardedFamily;
  let sofia: string;
  let mateo: string;
  let lucia: string;
  let sofiaToken: string;
  let math: { id: string; code: string };
  let spanish: { id: string; code: string };
  let ai: FakeAi;
  let extractReply: (request: unknown) => unknown;

  const respond = (task: AiTask, request: unknown) => {
    if (task === 'extract') {
      const out = extractReply(request);
      return out instanceof Error ? out : jsonMessage(out);
    }
    if (task === 'tag') {
      // Tag every chunk with the first objective id listed in the request.
      const ids = /- ([0-9a-f-]{36}):/.exec(JSON.stringify(request))?.[1];
      return jsonMessage({ objectiveIds: ids ? [ids] : [] });
    }
    return new Error('unexpected AI task');
  };

  beforeAll(async () => {
    h = await createHarness();
    const suffix = randomUUID().slice(0, 8);
    const subjects = await h.db
      .insertInto('subjects')
      .values([
        { code: `math-${suffix}`, name_es: 'Matemáticas', name_en: 'Math' },
        { code: `spanish-${suffix}`, name_es: 'Español', name_en: 'Spanish', is_language: true },
      ])
      .returning(['id', 'code'])
      .execute();
    [math, spanish] = subjects as [{ id: string; code: string }, { id: string; code: string }];
    fam = await onboardFamily(h, 'Ingesta A');
    other = await onboardFamily(h, 'Ingesta B');
    sofia = (await createStudent(h, fam.token, { subjectIds: [math.id] })).id;
    mateo = (await createStudent(h, fam.token, { displayName: 'Mateo' })).id;
    lucia = (await createStudent(h, other.token, { displayName: 'Lucía' })).id;
    sofiaToken = (await studentTokenFor(h, fam, sofia)).token;
  });

  beforeEach(() => {
    extractReply = () => ({ ...extraction(), subjectGuess: math.code });
    ai = fakeJobDeps(h, respond);
    h.jobs.sent.length = 0;
  });

  afterAll(async () => {
    await sql`delete from families where id in (${fam.familyId}, ${other.familyId})`.execute(h.db);
    await sql`delete from subjects where id in (${math.id}, ${spanish.id})`.execute(h.db);
    await h.close();
  });

  async function upload(
    token: string,
    studentId: string | undefined,
    contentType: MaterialContentType = 'image/jpeg',
    opts: { put?: boolean; bytes?: number; storedType?: string } = {},
  ): Promise<{ uploadId: string; path: string }> {
    const res = await h.request('POST', '/v1/uploads', {
      token,
      body: { purpose: 'material', contentType, sizeBytes: 1000, studentId },
    });
    expect(res.status).toBe(201);
    const ticket = UploadTicket.parse(res.body);
    const row = await h.db
      .selectFrom('uploads')
      .select('storage_path')
      .where('id', '=', ticket.uploadId)
      .executeTakeFirstOrThrow();
    if (opts.put !== false) {
      h.storage.put(
        row.storage_path,
        new Uint8Array(opts.bytes ?? 1000).fill(7),
        opts.storedType ?? contentType,
      );
    }
    return { uploadId: ticket.uploadId, path: row.storage_path };
  }

  async function createMaterial(
    token: string,
    studentId: string,
    uploadIds: string[],
    extra: Record<string, unknown> = {},
  ) {
    return h.request('POST', '/v1/materials', {
      token,
      body: { studentId, uploadIds, ...extra },
    });
  }

  async function readyForConfirmation(studentId = sofia, token = fam.token): Promise<string> {
    const up = await upload(token, studentId);
    const res = await createMaterial(token, studentId, [up.uploadId]);
    expect(res.status).toBe(201);
    const id = Material.parse(res.body).id;
    await runMaterialExtract(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
    return id;
  }

  async function setAiConsent(studentId: string, granted: boolean) {
    const res = await h.request('POST', '/v1/consents', {
      token: fam.token,
      body: { type: 'ai_processing', studentId, version: '1.0', granted },
    });
    expect(res.status).toBe(201);
  }

  async function setBudget(familyId: string, usd: number) {
    await h.db
      .updateTable('families')
      .set({ ai_monthly_budget_usd: usd })
      .where('id', '=', familyId)
      .execute();
  }

  // ---------------------------------------------------------------- uploads
  describe('POST /v1/uploads', () => {
    it('BE-ING-01 returns a signed upload URL for a private, id-only path', async () => {
      const res = await h.request('POST', '/v1/uploads', {
        token: fam.token,
        body: { purpose: 'material', studentId: sofia, contentType: 'image/jpeg', sizeBytes: 5000 },
      });
      expect(res.status).toBe(201);
      const ticket = UploadTicket.parse(res.body);
      expect(ticket).toMatchObject({
        method: 'PUT',
        headers: { 'content-type': 'image/jpeg' },
        maxBytes: 10 * 1024 * 1024,
      });
      const row = await h.db
        .selectFrom('uploads')
        .selectAll()
        .where('id', '=', ticket.uploadId)
        .executeTakeFirstOrThrow();
      expect(row).toMatchObject({
        family_id: fam.familyId,
        student_id: sofia,
        status: 'pending',
        created_by_role: 'guardian',
        storage_path: `materials/${fam.familyId}/uploads/${ticket.uploadId}.jpg`,
      });
      expect(ticket.uploadUrl).toContain(row.storage_path);
    });

    it('BE-ING-01 enforces type and size limits (images ≤ 10 MB, PDF ≤ 20 MB)', async () => {
      const send = (contentType: string, sizeBytes: number) =>
        h.request('POST', '/v1/uploads', {
          token: fam.token,
          body: { purpose: 'material', studentId: sofia, contentType, sizeBytes },
        });
      expect((await send('image/png', 10 * 1024 * 1024 + 1)).status).toBe(400);
      expect((await send('application/pdf', 20 * 1024 * 1024)).status).toBe(201);
      expect((await send('application/pdf', 20 * 1024 * 1024 + 1)).status).toBe(400);
      expect((await send('image/gif', 10)).status).toBe(400);
    });

    it('BE-ING-01 a student uploads for herself only; a guardian must name the student', async () => {
      const own = await h.request('POST', '/v1/uploads', {
        token: sofiaToken,
        body: { purpose: 'material', contentType: 'image/webp', sizeBytes: 10 },
      });
      expect(own.status).toBe(201);
      const sibling = await h.request('POST', '/v1/uploads', {
        token: sofiaToken,
        body: { purpose: 'material', studentId: mateo, contentType: 'image/webp', sizeBytes: 10 },
      });
      expect(sibling.status).toBe(404);
      const noStudent = await h.request('POST', '/v1/uploads', {
        token: fam.token,
        body: { purpose: 'material', contentType: 'image/webp', sizeBytes: 10 },
      });
      expect(noStudent.status).toBe(400);
      const otherFamily = await h.request('POST', '/v1/uploads', {
        token: other.token,
        body: { purpose: 'material', studentId: sofia, contentType: 'image/webp', sizeBytes: 10 },
      });
      expect(otherFamily.status).toBe(404);
      const calendar = await h.request('POST', '/v1/uploads', {
        token: sofiaToken,
        body: { purpose: 'calendar_import', contentType: 'text/csv', sizeBytes: 10 },
      });
      expect(calendar.status).toBe(403);
      const guardianCalendar = await h.request('POST', '/v1/uploads', {
        token: fam.token,
        body: { purpose: 'calendar_import', contentType: 'text/csv', sizeBytes: 10 },
      });
      expect(guardianCalendar.status).toBe(201);
    });

    it('BE-X-05 needs minor_profile and ai_processing for the student', async () => {
      await setAiConsent(mateo, false);
      const res = await h.request('POST', '/v1/uploads', {
        token: fam.token,
        body: { purpose: 'material', studentId: mateo, contentType: 'image/jpeg', sizeBytes: 10 },
      });
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({
        error: {
          code: 'CONSENT_REQUIRED',
          details: { consent: 'ai_processing', studentId: mateo },
        },
      });
      await setAiConsent(mateo, true);
    });

    it('BE-AI-04 refuses new uploads when the family is over its AI budget', async () => {
      await setBudget(fam.familyId, 0);
      const res = await h.request('POST', '/v1/uploads', {
        token: fam.token,
        body: { purpose: 'material', studentId: sofia, contentType: 'image/jpeg', sizeBytes: 10 },
      });
      expect(res.status).toBe(402);
      expect(res.body).toMatchObject({ error: { code: 'AI_BUDGET_EXCEEDED' } });
      await setBudget(fam.familyId, 20);
    });
  });

  // ---------------------------------------------------------------- materials
  describe('POST /v1/materials', () => {
    it('BE-ING-01 BE-ING-02 creates the material, moves pages to materials/{family}/{material}/{page} and enqueues material.extract', async () => {
      const a = await upload(fam.token, sofia);
      const b = await upload(fam.token, sofia, 'image/png');
      const res = await createMaterial(fam.token, sofia, [a.uploadId, b.uploadId], {
        subjectHint: math.id,
      });
      expect(res.status).toBe(201);
      const material = Material.parse(res.body);
      expect(material).toMatchObject({
        studentId: sofia,
        kind: 'photo',
        status: 'uploaded',
        subjectId: math.id,
        pageCount: 2,
        detection: null,
        embedded: false,
      });
      const p1 = `materials/${fam.familyId}/${material.id}/1.jpg`;
      const p2 = `materials/${fam.familyId}/${material.id}/2.png`;
      expect(h.storage.objects.has(p1) && h.storage.objects.has(p2)).toBe(true);
      expect(h.storage.objects.has(a.path)).toBe(false);
      expect(material.pages.map((p) => p.pageNumber)).toEqual([1, 2]);
      expect(h.jobs.sent).toEqual([
        {
          queue: QUEUES.materialExtract,
          data: { materialId: material.id, familyId: fam.familyId },
          singletonKey: material.id,
        },
      ]);
      const uploads = await h.db
        .selectFrom('uploads')
        .select(['status', 'material_id', 'page_number'])
        .where('id', 'in', [a.uploadId, b.uploadId])
        .orderBy('page_number')
        .execute();
      expect(uploads).toEqual([
        { status: 'attached', material_id: material.id, page_number: 1 },
        { status: 'attached', material_id: material.id, page_number: 2 },
      ]);
      // An upload is used once.
      const again = await createMaterial(fam.token, sofia, [a.uploadId]);
      expect(again.status).toBe(409);
    });

    it('BE-ING-01 checks the stored object: missing, too large, wrong type, mixed PDF', async () => {
      const missing = await upload(fam.token, sofia, 'image/jpeg', { put: false });
      const res1 = await createMaterial(fam.token, sofia, [missing.uploadId]);
      expect(res1.status).toBe(400);
      expect(res1.body).toMatchObject({ error: { details: [{ code: 'upload_missing' }] } });

      const big = await upload(fam.token, sofia, 'image/jpeg', { bytes: 10 * 1024 * 1024 + 1 });
      const res2 = await createMaterial(fam.token, sofia, [big.uploadId]);
      expect(res2.body).toMatchObject({ error: { details: [{ code: 'upload_too_large' }] } });

      const lying = await upload(fam.token, sofia, 'image/jpeg', { storedType: 'text/html' });
      const res3 = await createMaterial(fam.token, sofia, [lying.uploadId]);
      expect(res3.body).toMatchObject({ error: { details: [{ code: 'upload_type_mismatch' }] } });

      const pdf = await upload(fam.token, sofia, 'application/pdf');
      const img = await upload(fam.token, sofia, 'image/jpeg');
      const res4 = await createMaterial(fam.token, sofia, [pdf.uploadId, img.uploadId]);
      expect(res4.body).toMatchObject({ error: { details: [{ code: 'mixed_upload_types' }] } });

      const single = await createMaterial(fam.token, sofia, [pdf.uploadId]);
      expect(single.status).toBe(201);
      expect(Material.parse(single.body).kind).toBe('pdf');
      expect(h.jobs.sent).toHaveLength(1);
    });

    it('BE-ING-01 uploads cannot cross students or families', async () => {
      const forMateo = await upload(fam.token, mateo);
      const res = await createMaterial(fam.token, sofia, [forMateo.uploadId]);
      expect(res.body).toMatchObject({ error: { details: [{ code: 'unknown_upload' }] } });
      // Sofía (student) cannot see Mateo's upload nor file a material for him.
      const asSofia = await createMaterial(sofiaToken, mateo, [forMateo.uploadId]);
      expect(asSofia.status).toBe(404);
      const otherFamily = await createMaterial(other.token, lucia, [forMateo.uploadId]);
      expect(otherFamily.body).toMatchObject({ error: { details: [{ code: 'unknown_upload' }] } });
    });

    it('BE-ING-01 an upload older than 24 h is expired', async () => {
      const old = await upload(fam.token, sofia);
      await h.db
        .updateTable('uploads')
        .set({ expires_at: new Date(h.clock.now - 1000) })
        .where('id', '=', old.uploadId)
        .execute();
      const res = await createMaterial(fam.token, sofia, [old.uploadId]);
      expect(res.body).toMatchObject({ error: { details: [{ code: 'upload_expired' }] } });
    });

    it('BE-X-05 BE-AI-04 consent and budget gates', async () => {
      const up = await upload(fam.token, sofia);
      await setAiConsent(sofia, false);
      expect((await createMaterial(fam.token, sofia, [up.uploadId])).status).toBe(403);
      await setAiConsent(sofia, true);
      await setBudget(fam.familyId, 0);
      const res = await createMaterial(fam.token, sofia, [up.uploadId]);
      expect(res.status).toBe(402);
      await setBudget(fam.familyId, 20);
      expect((await createMaterial(fam.token, sofia, [up.uploadId])).status).toBe(201);
    });

    it('a student creates a material from her own upload; a failed enqueue is recovered by material.sweep', async () => {
      const up = await upload(sofiaToken, undefined);
      h.jobs.failNext = true;
      const res = await createMaterial(sofiaToken, sofia, [up.uploadId]);
      expect(res.status).toBe(201);
      const material = Material.parse(res.body);
      expect(h.jobs.sent).toHaveLength(0);
      const row = await h.db
        .selectFrom('materials')
        .select('uploaded_by_role')
        .where('id', '=', material.id)
        .executeTakeFirstOrThrow();
      expect(row.uploaded_by_role).toBe('student');

      h.clock.now += 3 * 60_000;
      await runMaterialSweep(ai.deps);
      expect(h.jobs.sent).toContainEqual({
        queue: QUEUES.materialExtract,
        data: { materialId: material.id, familyId: fam.familyId },
        singletonKey: material.id,
      });
    });
  });

  // ---------------------------------------------------------------- material.extract
  describe('job material.extract', () => {
    it('BE-ING-02 BE-ING-04 extracts each page and proposes a new topic', async () => {
      const id = await readyForConfirmation();
      expect(ai.claude.count('extract')).toBe(1);
      const req = ai.claude.calls[0]?.request;
      expect(JSON.stringify(req?.messages)).toContain('"type":"image"');
      const res = await h.request('GET', `/v1/materials/${id}`, { token: fam.token });
      const material = Material.parse(res.body);
      expect(material.status).toBe('needs_confirmation');
      expect(material.title).toBe('Fracciones equivalentes');
      expect(material.detection).toMatchObject({
        subjectId: math.id,
        subjectCode: math.code,
        topicTitle: 'Fracciones equivalentes',
        legibility: 0.92,
        warnings: [],
        proposal: { action: 'new_topic' },
        pages: [{ pageNumber: 1, legibility: 0.92 }],
      });
      expect(material.detection?.objectives).toHaveLength(3);
      const page = await h.db
        .selectFrom('material_pages')
        .select(['ocr_text', 'legibility'])
        .where('material_id', '=', id)
        .executeTakeFirstOrThrow();
      expect(page.ocr_text).toContain('Fracciones equivalentes');
      // BE-AI-02: usage metered per family/student.
      const usage = await h.db
        .selectFrom('ai_usage')
        .select(['feature', 'student_id'])
        .where('family_id', '=', fam.familyId)
        .where('feature', '=', 'extract')
        .execute();
      expect(usage.length).toBeGreaterThan(0);
      expect(usage.every((u) => u.student_id === sofia)).toBe(true);
    });

    it('BE-ING-03 a page with legibility < 0.5 adds ILLEGIBLE_PAGE and still asks for confirmation', async () => {
      extractReply = () => ({ ...extraction({ legibility: 0.3 }), subjectGuess: math.code });
      const id = await readyForConfirmation();
      const material = Material.parse(
        (await h.request('GET', `/v1/materials/${id}`, { token: fam.token })).body,
      );
      expect(material.status).toBe('needs_confirmation');
      expect(material.detection?.warnings).toContain('ILLEGIBLE_PAGE');
    });

    it('BE-ING-04 proposes an existing topic of the same subject at similarity ≥ 0.85', async () => {
      const topic = await h.db
        .insertInto('topics')
        .values({
          family_id: fam.familyId,
          student_id: sofia,
          subject_id: math.id,
          title: 'Las fracciones equivalentes',
          grade: 4,
          source: 'manual',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      ai = fakeJobDeps(h, respond, { 'Las fracciones equivalentes': 'Fracciones equivalentes' });
      const id = await readyForConfirmation();
      const material = Material.parse(
        (await h.request('GET', `/v1/materials/${id}`, { token: fam.token })).body,
      );
      expect(material.detection?.proposal).toEqual({
        action: 'existing_topic',
        topicId: topic.id,
        similarity: 1,
      });
      expect(ai.embeddings.calls).toHaveLength(1);

      // A different title is orthogonal → new topic.
      extractReply = () => ({
        ...extraction({ topicGuess: 'Decimales' }),
        subjectGuess: math.code,
      });
      const id2 = await readyForConfirmation();
      const m2 = Material.parse(
        (await h.request('GET', `/v1/materials/${id2}`, { token: fam.token })).body,
      );
      expect(m2.detection?.proposal).toEqual({ action: 'new_topic' });
      await h.db.deleteFrom('topics').where('id', '=', topic.id).execute();
    });

    it('BE-ING-07 passes the template curriculum for the student grade and links its ids', async () => {
      const tt = await h.db
        .insertInto('template_topics')
        .values({ subject_id: math.id, grade: 4, title: 'Fracciones (MEP)' })
        .returning('id')
        .executeTakeFirstOrThrow();
      const to = await h.db
        .insertInto('template_objectives')
        .values({ template_topic_id: tt.id, title: 'Reconocer fracciones equivalentes' })
        .returning('id')
        .executeTakeFirstOrThrow();
      extractReply = () => ({
        ...extraction({
          templateTopicId: tt.id,
          objectives: [
            { title: 'Reconocer', templateObjectiveId: to.id },
            { title: 'Comparar' },
            { title: 'Simplificar' },
          ],
        }),
        subjectGuess: math.code,
      });
      const id = await readyForConfirmation();
      expect(JSON.stringify(ai.claude.calls[0]?.request.messages)).toContain(tt.id);
      const material = Material.parse(
        (await h.request('GET', `/v1/materials/${id}`, { token: fam.token })).body,
      );
      expect(material.detection?.templateTopicId).toBe(tt.id);
      expect(material.detection?.objectives[0]?.templateObjectiveId).toBe(to.id);
      await h.db.deleteFrom('template_topics').where('id', '=', tt.id).execute();
    });

    it('BE-ING-02 is idempotent: a re-delivered job does not call the model again', async () => {
      const id = await readyForConfirmation();
      await runMaterialExtract(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      expect(ai.claude.count('extract')).toBe(1);
      // Wrong family in the payload: nothing happens (service role filtered by family_id).
      await runMaterialExtract(ai.deps, { materialId: id, familyId: other.familyId }, ATTEMPT);
      expect(ai.claude.count('extract')).toBe(1);
    });

    async function pendingMaterial(): Promise<string> {
      const up = await upload(fam.token, sofia);
      return Material.parse((await createMaterial(fam.token, sofia, [up.uploadId])).body).id;
    }

    async function statusOf(id: string) {
      return h.db
        .selectFrom('materials')
        .select(['status', 'error'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
    }

    it('BE-AI-03 an invalid model answer fails the material with AI_UNAVAILABLE (no retry)', async () => {
      extractReply = () => ({ text: 'x' });
      const id = await pendingMaterial();
      await runMaterialExtract(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      expect(await statusOf(id)).toEqual({ status: 'failed', error: 'AI_UNAVAILABLE' });
    });

    it('BE-AI-02 a transient AI outage is retried by pg-boss and fails on the last attempt', async () => {
      extractReply = () => new TransportError({ status: 503 });
      const id = await pendingMaterial();
      await expect(
        runMaterialExtract(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT),
      ).rejects.toThrow();
      expect(await statusOf(id)).toEqual({ status: 'processing', error: null });
      await runMaterialExtract(ai.deps, { materialId: id, familyId: fam.familyId }, LAST_ATTEMPT);
      expect(await statusOf(id)).toEqual({ status: 'failed', error: 'AI_UNAVAILABLE' });
    });

    it('BE-AI-04 over budget: fails with AI_BUDGET_EXCEEDED before calling the model', async () => {
      const id = await pendingMaterial();
      await setBudget(fam.familyId, 0);
      await runMaterialExtract(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      await setBudget(fam.familyId, 20);
      expect(await statusOf(id)).toEqual({ status: 'failed', error: 'AI_BUDGET_EXCEEDED' });
      expect(ai.claude.calls).toHaveLength(0);
    });

    it('BE-X-05 consent revoked after upload: fails with CONSENT_REQUIRED, no AI call', async () => {
      const id = await pendingMaterial();
      await setAiConsent(sofia, false);
      await runMaterialExtract(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      await setAiConsent(sofia, true);
      expect(await statusOf(id)).toEqual({ status: 'failed', error: 'CONSENT_REQUIRED' });
      expect(ai.claude.calls).toHaveLength(0);
    });

    it('BE-ING-01 moves a page the API could not move; a missing object fails with UPLOAD_MISSING', async () => {
      const up = await upload(fam.token, sofia);
      const id = Material.parse((await createMaterial(fam.token, sofia, [up.uploadId])).body).id;
      const finalPath = `materials/${fam.familyId}/${id}/1.jpg`;
      // Simulate a move that did not happen.
      const obj = h.storage.objects.get(finalPath);
      if (!obj) throw new Error('page not moved');
      h.storage.objects.delete(finalPath);
      h.storage.objects.set(up.path, obj);
      await runMaterialExtract(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      expect(h.storage.objects.has(finalPath)).toBe(true);
      expect((await statusOf(id)).status).toBe('needs_confirmation');

      const gone = await pendingMaterial();
      h.storage.objects.delete(`materials/${fam.familyId}/${gone}/1.jpg`);
      await runMaterialExtract(ai.deps, { materialId: gone, familyId: fam.familyId }, ATTEMPT);
      expect(await statusOf(gone)).toEqual({ status: 'failed', error: 'UPLOAD_MISSING' });
    });
  });

  // ---------------------------------------------------------------- reads
  describe('GET materials', () => {
    it('signed page URLs are valid ≤ 10 minutes', async () => {
      const id = await readyForConfirmation();
      h.storage.signedReads.length = 0;
      const material = Material.parse(
        (await h.request('GET', `/v1/materials/${id}`, { token: sofiaToken })).body,
      );
      expect(material.pages).toHaveLength(1);
      expect(h.storage.signedReads.every((s) => s.expiresInSeconds <= 600)).toBe(true);
      const ttl = Date.parse(material.pages[0]?.urlExpiresAt ?? '') - h.clock.now;
      expect(ttl).toBeLessThanOrEqual(600_000);
    });

    it('lists a student materials newest first; siblings and other families are hidden', async () => {
      const res = await h.request('GET', `/v1/students/${sofia}/materials?limit=2`, {
        token: fam.token,
      });
      expect(res.status).toBe(200);
      const { materials } = MaterialList.parse(res.body);
      expect(materials).toHaveLength(2);
      expect(materials.every((m) => m.studentId === sofia)).toBe(true);
      const created = materials.map((m) => Date.parse(m.createdAt));
      expect(created[0]).toBeGreaterThanOrEqual(created[1] ?? 0);

      const id = materials[0]?.id ?? '';
      expect((await h.request('GET', `/v1/materials/${id}`, { token: other.token })).status).toBe(
        404,
      );
      const mateoToken = (await studentTokenFor(h, fam, mateo)).token;
      expect((await h.request('GET', `/v1/materials/${id}`, { token: mateoToken })).status).toBe(
        404,
      );
      expect(
        (await h.request('GET', `/v1/students/${sofia}/materials`, { token: mateoToken })).status,
      ).toBe(404);
      expect(
        (await h.request('GET', `/v1/students/${sofia}/materials?limit=0`, { token: fam.token }))
          .status,
      ).toBe(400);
    });
  });

  // ---------------------------------------------------------------- confirm
  describe('POST /v1/materials/:id/confirm', () => {
    const objectives = [
      { title: 'Identificar fracciones equivalentes' },
      { title: 'Comparar fracciones' },
      { title: 'Simplificar fracciones' },
    ];

    it('BE-ING-05 guardian confirms a new topic: topic + 3-6 objectives, material ready, material.embed enqueued', async () => {
      const id = await readyForConfirmation();
      h.jobs.sent.length = 0;
      const res = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: fam.token,
        body: {
          subjectId: math.id,
          newTopic: { title: 'Fracciones equivalentes', termLabel: 'I Trimestre' },
          objectives,
        },
      });
      expect(res.status).toBe(200);
      const { material, topic } = ConfirmMaterialResponse.parse(res.body);
      expect(material).toMatchObject({ status: 'ready', topicId: topic.id, subjectId: math.id });
      expect(material.confirmedAt).not.toBeNull();
      expect(topic).toMatchObject({
        studentId: sofia,
        subjectId: math.id,
        source: 'material',
        grade: 4,
        termLabel: 'I Trimestre',
        objectiveCount: 3,
      });
      expect(topic.objectives.map((o) => [o.title, o.position])).toEqual([
        ['Identificar fracciones equivalentes', 0],
        ['Comparar fracciones', 1],
        ['Simplificar fracciones', 2],
      ]);
      expect(h.jobs.sent).toEqual([
        {
          queue: QUEUES.materialEmbed,
          data: { materialId: id, familyId: fam.familyId },
          singletonKey: id,
        },
      ]);
      const again = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: fam.token,
        body: { subjectId: math.id, newTopic: { title: 'Otra' }, objectives },
      });
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ error: { details: { reason: 'already_confirmed' } } });
    });

    it('BE-ING-05 a student adds her material to an existing topic (rename + add objectives)', async () => {
      const topic = await h.db
        .insertInto('topics')
        .values({
          family_id: fam.familyId,
          student_id: sofia,
          subject_id: math.id,
          title: 'Fracciones',
          grade: 4,
          source: 'manual',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const [o1] = await h.db
        .insertInto('learning_objectives')
        .values([
          { family_id: fam.familyId, topic_id: topic.id, title: 'Uno', position: 0 },
          { family_id: fam.familyId, topic_id: topic.id, title: 'Dos', position: 1 },
        ])
        .returning('id')
        .execute();
      const id = await readyForConfirmation();

      const tooFew = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: sofiaToken,
        body: { subjectId: math.id, topicId: topic.id, objectives: [] },
      });
      expect(tooFew.body).toMatchObject({ error: { details: [{ code: 'objective_count' }] } });
      const mismatch = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: sofiaToken,
        body: { subjectId: spanish.id, topicId: topic.id, objectives: [{ title: 'Tres' }] },
      });
      expect(mismatch.body).toMatchObject({ error: { details: [{ code: 'subject_mismatch' }] } });

      const res = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: sofiaToken,
        body: {
          subjectId: math.id,
          topicId: topic.id,
          objectives: [{ id: o1?.id, title: 'Uno (corregido)' }, { title: 'Tres' }],
        },
      });
      expect(res.status).toBe(200);
      const { topic: detail, material } = ConfirmMaterialResponse.parse(res.body);
      expect(material.status).toBe('ready');
      expect(detail.objectives.map((o) => o.title)).toEqual(['Uno (corregido)', 'Dos', 'Tres']);
    });

    it('BE-ING-05 rejects a sibling topic, unknown subjects and confirming before extraction', async () => {
      const mateoTopic = await h.db
        .insertInto('topics')
        .values({
          family_id: fam.familyId,
          student_id: mateo,
          subject_id: math.id,
          title: 'Álgebra',
          grade: 7,
          source: 'manual',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const id = await readyForConfirmation();
      const sibling = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: fam.token,
        body: { subjectId: math.id, topicId: mateoTopic.id, objectives: [{ title: 'x' }] },
      });
      expect(sibling.body).toMatchObject({ error: { details: [{ code: 'unknown_topic' }] } });
      const unknownSubject = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: fam.token,
        body: { subjectId: randomUUID(), newTopic: { title: 'x' }, objectives },
      });
      expect(unknownSubject.body).toMatchObject({
        error: { details: [{ code: 'unknown_subject' }] },
      });
      const otherFamily = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: other.token,
        body: { subjectId: math.id, newTopic: { title: 'x' }, objectives },
      });
      expect(otherFamily.status).toBe(404);

      const up = await upload(fam.token, sofia);
      const pending = Material.parse(
        (await createMaterial(fam.token, sofia, [up.uploadId])).body,
      ).id;
      const early = await h.request('POST', `/v1/materials/${pending}/confirm`, {
        token: fam.token,
        body: { subjectId: math.id, newTopic: { title: 'x' }, objectives },
      });
      expect(early.status).toBe(409);
    });

    it('BE-X-05 confirming needs ai_processing (it triggers embedding)', async () => {
      const id = await readyForConfirmation();
      await setAiConsent(sofia, false);
      const res = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: fam.token,
        body: { subjectId: math.id, newTopic: { title: 'x' }, objectives },
      });
      await setAiConsent(sofia, true);
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'CONSENT_REQUIRED' } });
    });
  });

  // ---------------------------------------------------------------- material.embed
  describe('job material.embed', () => {
    async function confirmed(): Promise<{ id: string; objectiveIds: string[] }> {
      const id = await readyForConfirmation();
      const res = await h.request('POST', `/v1/materials/${id}/confirm`, {
        token: fam.token,
        body: {
          subjectId: math.id,
          newTopic: { title: 'Fracciones' },
          objectives: [{ title: 'Uno' }, { title: 'Dos' }, { title: 'Tres' }],
        },
      });
      const { topic } = ConfirmMaterialResponse.parse(res.body);
      return { id, objectiveIds: topic.objectives.map((o) => o.id) };
    }

    it('BE-ING-06 stores ~500-token chunks with page numbers, 1024-d embeddings and objective tags', async () => {
      const { id, objectiveIds } = await confirmed();
      await runMaterialEmbed(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      const chunks = await h.db
        .selectFrom('material_chunks')
        .select([
          'student_id',
          'page_number',
          'content',
          'objective_ids',
          sql<number>`extensions.vector_dims(embedding)`.as('dims'),
        ])
        .where('material_id', '=', id)
        .execute();
      expect(chunks.length).toBeGreaterThan(0);
      for (const c of chunks) {
        expect(c).toMatchObject({ student_id: sofia, page_number: 1, dims: 1024 });
        expect(c.content.length).toBeLessThanOrEqual(2000);
        expect(c.objective_ids).toEqual([objectiveIds[0]]);
      }
      const material = Material.parse(
        (await h.request('GET', `/v1/materials/${id}`, { token: fam.token })).body,
      );
      expect(material).toMatchObject({ status: 'ready', embedded: true, error: null });
      const usage = await h.db
        .selectFrom('ai_usage')
        .select('feature')
        .where('family_id', '=', fam.familyId)
        .where('feature', 'in', ['embed', 'classify'])
        .execute();
      expect(new Set(usage.map((u) => u.feature))).toEqual(new Set(['embed', 'classify']));

      // Idempotent.
      const calls = ai.embeddings.calls.length;
      await runMaterialEmbed(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      expect(ai.embeddings.calls.length).toBe(calls);
    });

    it('BE-AI-04 over budget: material stays ready with error AI_BUDGET_EXCEEDED; the sweeper retries once under budget', async () => {
      const { id } = await confirmed();
      await setBudget(fam.familyId, 0);
      await runMaterialEmbed(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      const row = await h.db
        .selectFrom('materials')
        .select(['status', 'error', 'embedded_at'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      expect(row).toEqual({ status: 'ready', error: 'AI_BUDGET_EXCEEDED', embedded_at: null });

      h.clock.now += 3 * 60_000;
      h.jobs.sent.length = 0;
      await runMaterialSweep(ai.deps);
      expect(h.jobs.sent.some((s) => s.singletonKey === id)).toBe(false);
      await setBudget(fam.familyId, 20);
      await runMaterialSweep(ai.deps);
      expect(h.jobs.sent).toContainEqual({
        queue: QUEUES.materialEmbed,
        data: { materialId: id, familyId: fam.familyId },
        singletonKey: id,
      });
    });

    it('BE-X-05 consent revoked before embedding: no Voyage call, error CONSENT_REQUIRED', async () => {
      const { id } = await confirmed();
      const calls = ai.embeddings.calls.length;
      await setAiConsent(sofia, false);
      await runMaterialEmbed(ai.deps, { materialId: id, familyId: fam.familyId }, ATTEMPT);
      await setAiConsent(sofia, true);
      expect(ai.embeddings.calls.length).toBe(calls);
      const row = await h.db
        .selectFrom('materials')
        .select('error')
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      expect(row.error).toBe('CONSENT_REQUIRED');
    });
  });

  it('BE-X-06 logs carry ids only, never extracted text', () => {
    const logs = h.logs.join('\n');
    expect(logs).not.toContain('Una fracción representa');
    expect(logs).not.toContain('Fracciones equivalentes');
  });
});
