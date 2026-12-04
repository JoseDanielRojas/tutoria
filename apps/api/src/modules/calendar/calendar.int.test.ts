// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import {
  CalendarConnection,
  CalendarConnectionList,
  CalendarImportPreview,
  ConfirmCalendarImportResponse,
  SchoolEvent,
  SchoolEventList,
  SchoolTerm,
  SchoolTermList,
  UploadTicket,
  type Student,
} from '@tutoria/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCalendarSync, runCalendarSyncDue } from '../../jobs/calendar-sync.ts';
import { InMemoryJobQueue } from '../../lib/jobs.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { createTestWorker } from '../../testing/worker.ts';

const RANGE = 'from=2027-03-01T00:00:00Z&to=2027-03-31T23:59:59Z';

const CSV = [
  'fecha,hora,tipo,materia,titulo,temas,estudiantes',
  '10/03/2027,07:30,examen,Matemáticas,Primer examen parcial,Fracciones; Decimales,Sofía',
  '12/03/2027,,tarea,Ciencias,Entregar maqueta,,',
  '19/03/2027,,feriado,,Día feriado,,',
  '20/03/2027,,examen,,Prueba corta,,',
  'no-es-fecha,,examen,,Mala fila,,',
].join('\n');

function ics(events: { uid: string; start: string; summary: string }[]): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Escuela//ES',
    ...events.flatMap((e) => [
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      'DTSTAMP:20270101T000000Z',
      `DTSTART:${e.start}`,
      `SUMMARY:${e.summary}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\r\n');
}

describe.skipIf(!TEST_DATABASE_URL)('M2 calendar [BE-CAL-01..04]', () => {
  let h: Harness;
  let jobs: InMemoryJobQueue;
  let famA: OnboardedFamily;
  let famB: OnboardedFamily;
  let sofia: Student;
  let mateo: Student;
  let fracciones: string;

  beforeAll(async () => {
    jobs = new InMemoryJobQueue();
    h = await createHarness({ deps: { jobs } });
    await sql`insert into subjects (code, name_es, name_en) values
      ('math', 'Matemáticas', 'Math'), ('science', 'Ciencias', 'Science')
      on conflict (code) do nothing`.execute(h.db);
    famA = await onboardFamily(h, 'A');
    famB = await onboardFamily(h, 'B');
    sofia = await createStudent(h, famA.token);
    mateo = await createStudent(h, famA.token, {
      displayName: 'Mateo',
      grade: 7,
      level: 'secondary',
    });
    const math = await h.db
      .selectFrom('subjects')
      .select('id')
      .where('code', '=', 'math')
      .executeTakeFirstOrThrow();
    fracciones = (
      await h.db
        .insertInto('topics')
        .values({
          family_id: famA.familyId,
          student_id: sofia.id,
          subject_id: math.id,
          title: 'Fracciones',
          grade: 4,
          source: 'manual',
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  });
  afterAll(async () => {
    await h.close();
  });

  describe('manual events', () => {
    let examId: string;

    it('BE-CAL-02 a guardian creates an exam for one student with evaluated topics', async () => {
      jobs.take();
      const res = await h.request('POST', '/v1/events', {
        token: famA.token,
        body: {
          type: 'exam',
          title: 'Examen de fracciones',
          startsAt: '2027-03-10T14:00:00Z',
          studentIds: [sofia.id],
          topicIds: [fracciones],
          topicLabels: ['Decimales'],
        },
      });
      expect(res.status).toBe(201);
      const e = SchoolEvent.parse(res.body);
      examId = e.id;
      expect(e).toMatchObject({
        source: 'manual',
        status: 'confirmed',
        studentIds: [sofia.id],
        topicIds: [fracciones],
        topicLabels: ['Decimales'],
      });
      // BE-PLN-05: a new exam regenerates the student's plan.
      expect(jobs.take('plan.generate').map((j) => j.data)).toEqual([
        { familyId: famA.familyId, studentId: sofia.id, reason: 'exam_event' },
      ]);
    });

    it('BE-CAL-02 without studentIds the event applies to every student', async () => {
      const res = await h.request('POST', '/v1/events', {
        token: famA.token,
        body: { type: 'holiday', title: 'Feriado', startsAt: '2027-03-15T06:00:00Z', allDay: true },
      });
      expect(res.status).toBe(201);
      expect(SchoolEvent.parse(res.body).studentIds.sort()).toEqual([sofia.id, mateo.id].sort());
    });

    it('BE-CAL-02 topics must belong to the targeted students', async () => {
      const res = await h.request('POST', '/v1/events', {
        token: famA.token,
        body: {
          type: 'exam',
          title: 'Otro',
          startsAt: '2027-03-11T14:00:00Z',
          studentIds: [mateo.id],
          topicIds: [fracciones],
        },
      });
      expect(res.status).toBe(400);
    });

    it('BE-CAL-02 merged view: each student sees only their events; siblings do not leak', async () => {
      const g = await h.request('GET', `/v1/students/${sofia.id}/events?${RANGE}`, {
        token: famA.token,
      });
      expect(g.status).toBe(200);
      expect(SchoolEventList.parse(g.body).events.map((e) => e.title)).toEqual([
        'Examen de fracciones',
        'Feriado',
      ]);
      const mateoToken = (await studentTokenFor(h, famA, mateo.id)).token;
      const m = await h.request('GET', `/v1/students/${mateo.id}/events?${RANGE}`, {
        token: mateoToken,
      });
      expect(SchoolEventList.parse(m.body).events.map((e) => e.title)).toEqual(['Feriado']);
      // A student cannot read a sibling's calendar.
      const other = await h.request('GET', `/v1/students/${sofia.id}/events?${RANGE}`, {
        token: mateoToken,
      });
      expect(other.status).toBe(404);
      // Another family cannot read it either.
      const b = await h.request('GET', `/v1/students/${sofia.id}/events?${RANGE}`, {
        token: famB.token,
      });
      expect(b.status).toBe(404);
    });

    it('BE-CAL-02 guardian family view filters by student', async () => {
      const res = await h.request('GET', `/v1/events?${RANGE}&studentId=${mateo.id}`, {
        token: famA.token,
      });
      expect(SchoolEventList.parse(res.body).events.map((e) => e.title)).toEqual(['Feriado']);
    });

    it('BE-CAL-02 PATCH moves the exam and regenerates; another family gets 404', async () => {
      jobs.take();
      const res = await h.request('PATCH', `/v1/events/${examId}`, {
        token: famA.token,
        body: { startsAt: '2027-03-12T14:00:00Z' },
      });
      expect(res.status).toBe(200);
      expect(SchoolEvent.parse(res.body).startsAt).toBe('2027-03-12T14:00:00.000Z');
      expect(jobs.take('plan.generate')).toHaveLength(1);
      const b = await h.request('PATCH', `/v1/events/${examId}`, {
        token: famB.token,
        body: { title: 'x' },
      });
      expect(b.status).toBe(404);
    });

    it('BE-CAL-02 students cannot create events', async () => {
      const token = (await studentTokenFor(h, famA, sofia.id)).token;
      const res = await h.request('POST', '/v1/events', {
        token,
        body: { type: 'exam', title: 'x', startsAt: '2027-03-11T14:00:00Z' },
      });
      expect(res.status).toBe(403);
    });

    it('BE-CAL-02 DELETE removes a manual event', async () => {
      const res = await h.request('DELETE', `/v1/events/${examId}`, { token: famA.token });
      expect(res.status).toBe(204);
      const after = await h.request('GET', `/v1/students/${sofia.id}/events?${RANGE}`, {
        token: famA.token,
      });
      expect(SchoolEventList.parse(after.body).events.map((e) => e.title)).toEqual(['Feriado']);
    });
  });

  describe('CSV / ICS imports', () => {
    let importId: string;

    it('BE-CAL-04 CSV import returns a preview with matching and writes nothing', async () => {
      const res = await h.request('POST', '/v1/calendar-imports', {
        token: famA.token,
        body: { format: 'csv', content: CSV },
      });
      expect(res.status).toBe(201);
      const p = CalendarImportPreview.parse(res.body);
      importId = p.id;
      expect(p.status).toBe('preview');
      expect(p.items).toHaveLength(4);
      const [exam, homework, holiday, quiz] = p.items;
      expect(exam).toMatchObject({
        type: 'exam',
        studentIds: [sofia.id],
        topicIds: [fracciones],
        topicLabels: ['Decimales'],
        status: 'confirmed',
      });
      expect(exam?.subjectId).not.toBeNull();
      expect(homework?.studentIds.sort()).toEqual([sofia.id, mateo.id].sort());
      expect(holiday?.status).toBe('confirmed');
      // BE-CAL-03: an exam without a detected subject waits for confirmation.
      expect(quiz).toMatchObject({ status: 'proposed', subjectId: null });
      expect(p.errors.some((e) => e.row === 6)).toBe(true);
      expect(p.warnings.some((w) => w.code === 'topic_not_matched')).toBe(true);
      const count = await h.db
        .selectFrom('school_events')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('family_id', '=', famA.familyId)
        .where('source', '=', 'csv')
        .executeTakeFirstOrThrow();
      expect(Number(count.n)).toBe(0);
    });

    it('BE-CAL-04 another family cannot read or confirm the preview', async () => {
      expect(
        (await h.request('GET', `/v1/calendar-imports/${importId}`, { token: famB.token })).status,
      ).toBe(404);
      expect(
        (
          await h.request('POST', `/v1/calendar-imports/${importId}/confirm`, {
            token: famB.token,
            body: {},
          })
        ).status,
      ).toBe(404);
    });

    it('BE-CAL-04 confirm writes the events (minus excluded rows) and plans exams', async () => {
      jobs.take();
      const res = await h.request('POST', `/v1/calendar-imports/${importId}/confirm`, {
        token: famA.token,
        body: { excludeIndexes: [3] },
      });
      expect(res.status).toBe(200);
      const r = ConfirmCalendarImportResponse.parse(res.body);
      expect(r).toMatchObject({ created: 3, updated: 0 });
      expect(
        jobs.take('plan.generate').map((j) => (j.data as { studentId: string }).studentId),
      ).toEqual([sofia.id]);
      const again = await h.request('POST', `/v1/calendar-imports/${importId}/confirm`, {
        token: famA.token,
        body: {},
      });
      expect(again.status).toBe(409);
    });

    it('BE-CAL-02 re-importing the same file updates instead of duplicating', async () => {
      const p = CalendarImportPreview.parse(
        (
          await h.request('POST', '/v1/calendar-imports', {
            token: famA.token,
            body: { format: 'csv', content: CSV },
          })
        ).body,
      );
      const r = ConfirmCalendarImportResponse.parse(
        (
          await h.request('POST', `/v1/calendar-imports/${p.id}/confirm`, {
            token: famA.token,
            body: {},
          })
        ).body,
      );
      expect(r).toMatchObject({ created: 1, updated: 3 });
    });

    it('BE-CAL-04 BE-ING-01 imports from an upload id; unknown uploads are rejected', async () => {
      // The file goes through POST /v1/uploads (purpose calendar_import) like any upload.
      const file = ics([
        { uid: 'u1@x', start: '20270405T140000Z', summary: 'Examen de Matemáticas' },
      ]);
      const ticket = await h.request('POST', '/v1/uploads', {
        token: famA.token,
        body: {
          purpose: 'calendar_import',
          contentType: 'text/calendar',
          sizeBytes: Buffer.byteLength(file),
        },
      });
      expect(ticket.status).toBe(201);
      const { uploadId } = UploadTicket.parse(ticket.body);
      const notYet = await h.request('POST', '/v1/calendar-imports', {
        token: famA.token,
        body: { format: 'ics', uploadId },
      });
      expect(notYet.status).toBe(400);
      h.storage.put(`imports/${famA.familyId}/${uploadId}.ics`, file, 'text/calendar');
      const ok = await h.request('POST', '/v1/calendar-imports', {
        token: famA.token,
        body: { format: 'ics', uploadId },
      });
      expect(ok.status).toBe(201);
      expect(CalendarImportPreview.parse(ok.body).items[0]).toMatchObject({
        type: 'exam',
        status: 'confirmed',
      });
      const missing = await h.request('POST', '/v1/calendar-imports', {
        token: famB.token,
        body: { format: 'ics', uploadId },
      });
      expect(missing.status).toBe(400);
    });
  });

  describe('iCal URL connections', () => {
    const URL_A = 'https://calendar.example.com/private/abc123.ics';
    let connectionId: string;

    it('BE-CAL-01 requires the calendar_access consent', async () => {
      const res = await h.request('POST', '/v1/calendar-connections', {
        token: famA.token,
        body: { provider: 'ical_url', label: 'Escuela', url: URL_A },
      });
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'CONSENT_REQUIRED' } });
    });

    it('DB-34 stores the URL only encrypted and never returns it; queues the first sync', async () => {
      const consent = await h.request('POST', '/v1/consents', {
        token: famA.token,
        body: { type: 'calendar_access', version: '1.0', granted: true },
      });
      expect(consent.status).toBe(201);
      jobs.take();
      const res = await h.request('POST', '/v1/calendar-connections', {
        token: famA.token,
        body: { provider: 'ical_url', label: 'Escuela', url: URL_A.replace('https', 'webcal') },
      });
      expect(res.status).toBe(201);
      const c = CalendarConnection.parse(res.body);
      connectionId = c.id;
      expect(JSON.stringify(res.body)).not.toContain('abc123');
      const row = await h.db
        .selectFrom('calendar_connections')
        .select('config')
        .where('id', '=', c.id)
        .executeTakeFirstOrThrow();
      expect(JSON.stringify(row.config)).not.toContain('abc123');
      const secret = await h.db
        .selectFrom('integration_secrets')
        .select(['ciphertext', 'key_version'])
        .where('owner_id', '=', c.id)
        .executeTakeFirstOrThrow();
      expect(secret.key_version).toBe(1);
      expect(secret.ciphertext.toString('utf8')).not.toContain('abc123');
      expect(jobs.take('calendar.sync')).toEqual([
        {
          queue: 'calendar.sync',
          data: { familyId: famA.familyId, connectionId: c.id },
          singletonKey: `calendar:${c.id}`,
        },
      ]);
      expect(h.logs.join('')).not.toContain('abc123');
    });

    it('BE-CAL-01 rejects non-https and private hosts', async () => {
      for (const url of ['http://example.com/a.ics', 'https://192.168.1.10/a.ics']) {
        const res = await h.request('POST', '/v1/calendar-connections', {
          token: famA.token,
          body: { provider: 'ical_url', label: 'x', url },
        });
        expect(res.status).toBe(400);
      }
    });

    it('BE-CAL-03 sync job upserts events and cancels the ones removed at the source', async () => {
      const w = createTestWorker(h);
      w.fetcher.feeds.set(
        URL_A,
        ics([
          { uid: 'e1@x', start: '20270310T140000Z', summary: 'Examen de Matemáticas' },
          { uid: 'e2@x', start: '20270311T140000Z', summary: 'Examen sorpresa' },
        ]),
      );
      const first = await runCalendarSync(w.deps, { familyId: famA.familyId, connectionId });
      expect(first).toMatchObject({ status: 'ok', created: 2, updated: 0, cancelled: 0 });
      const events = await h.db
        .selectFrom('school_events')
        .select(['source_ref', 'status', 'subject_id'])
        .where('connection_id', '=', connectionId)
        .orderBy('source_ref')
        .execute();
      expect(events.map((e) => e.status)).toEqual(['confirmed', 'proposed']);
      expect(w.jobs.take('plan.generate')).toHaveLength(2);

      w.fetcher.feeds.set(
        URL_A,
        ics([{ uid: 'e1@x', start: '20270310T140000Z', summary: 'Examen de Matemáticas' }]),
      );
      const second = await runCalendarSync(w.deps, { familyId: famA.familyId, connectionId });
      expect(second).toMatchObject({ status: 'ok', created: 0, updated: 1, cancelled: 1 });
      const list = CalendarConnectionList.parse(
        (await h.request('GET', '/v1/calendar-connections', { token: famA.token })).body,
      );
      expect(list.connections.find((c) => c.id === connectionId)).toMatchObject({
        status: 'active',
        lastError: null,
      });
    });

    it('BE-CAL-03 low-confidence AI detection keeps the event proposed; high confidence confirms', async () => {
      const w = createTestWorker(h, {
        classifier: {
          classify: ({ title }) =>
            Promise.resolve(
              title.includes('Álgebra')
                ? { subjectCode: 'math', confidence: 0.9 }
                : { subjectCode: 'science', confidence: 0.4 },
            ),
        },
      });
      w.fetcher.feeds.set(
        URL_A,
        ics([
          { uid: 'e1@x', start: '20270310T140000Z', summary: 'Examen de Matemáticas' },
          { uid: 'a1@x', start: '20270312T140000Z', summary: 'Examen de Álgebra' },
          { uid: 'a2@x', start: '20270313T140000Z', summary: 'Tarea del proyecto' },
        ]),
      );
      await runCalendarSync(w.deps, { familyId: famA.familyId, connectionId });
      const rows = await h.db
        .selectFrom('school_events')
        .select(['source_ref', 'status'])
        .where('connection_id', '=', connectionId)
        .where('source_ref', 'in', ['a1@x', 'a2@x'])
        .orderBy('source_ref')
        .execute();
      expect(rows.map((r) => r.status)).toEqual(['confirmed', 'proposed']);
    });

    it('BE-CAL-03 a failing feed marks the connection with an error code and keeps events', async () => {
      const w = createTestWorker(h);
      const out = await runCalendarSync(w.deps, { familyId: famA.familyId, connectionId });
      expect(out).toEqual({ status: 'error', code: 'fetch_failed' });
      const c = await h.db
        .selectFrom('calendar_connections')
        .select(['status', 'last_error'])
        .where('id', '=', connectionId)
        .executeTakeFirstOrThrow();
      expect(c).toEqual({ status: 'error', last_error: 'fetch_failed' });
      const live = await h.db
        .selectFrom('school_events')
        .select('id')
        .where('connection_id', '=', connectionId)
        .where('status', '<>', 'cancelled')
        .execute();
      expect(live.length).toBeGreaterThan(0);
    });

    it('BE-CAL-03 on-demand sync queues a job; the cron queues connections due after 6 h', async () => {
      jobs.take();
      const res = await h.request('POST', `/v1/calendar-connections/${connectionId}/sync`, {
        token: famA.token,
      });
      expect(res.status).toBe(202);
      expect(jobs.take('calendar.sync')).toHaveLength(1);
      const w = createTestWorker(h);
      await h.db
        .updateTable('calendar_connections')
        .set({ last_synced_at: new Date(h.clock.now - 7 * 3_600_000) })
        .where('id', '=', connectionId)
        .execute();
      await runCalendarSyncDue(w.deps);
      expect(
        w.jobs
          .take('calendar.sync')
          .some((j) => (j.data as { connectionId: string }).connectionId === connectionId),
      ).toBe(true);
    });

    it('BE-CAL-01 DELETE removes the connection, its secret and its events', async () => {
      const res = await h.request('DELETE', `/v1/calendar-connections/${connectionId}`, {
        token: famA.token,
      });
      expect(res.status).toBe(204);
      const secrets = await h.db
        .selectFrom('integration_secrets')
        .select('id')
        .where('owner_id', '=', connectionId)
        .execute();
      expect(secrets).toHaveLength(0);
      const events = await h.db
        .selectFrom('school_events')
        .select('id')
        .where('connection_id', '=', connectionId)
        .execute();
      expect(events).toHaveLength(0);
    });
  });

  describe('school terms', () => {
    it('creates and lists terms per family', async () => {
      const res = await h.request('POST', '/v1/school-terms', {
        token: famA.token,
        body: { name: 'I Trimestre', startsOn: '2027-02-01', endsOn: '2027-05-31' },
      });
      expect(res.status).toBe(201);
      expect(SchoolTerm.parse(res.body)).toMatchObject({ name: 'I Trimestre', schoolId: null });
      const listA = SchoolTermList.parse(
        (await h.request('GET', '/v1/school-terms', { token: famA.token })).body,
      );
      const listB = SchoolTermList.parse(
        (await h.request('GET', '/v1/school-terms', { token: famB.token })).body,
      );
      expect(listA.terms).toHaveLength(1);
      expect(listB.terms).toHaveLength(0);
      const bad = await h.request('POST', '/v1/school-terms', {
        token: famA.token,
        body: { name: 'x', startsOn: '2027-05-01', endsOn: '2027-02-01' },
      });
      expect(bad.status).toBe(400);
    });
  });
});
