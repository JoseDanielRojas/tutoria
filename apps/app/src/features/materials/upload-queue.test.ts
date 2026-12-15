import type { CreateMaterialRequest, CreateUploadRequest, UploadTicket } from '@tutoria/contracts';

import type { ApiError } from '@/api/errors';
import type { M1Result } from '@/api/m1';
import type { M3Api, MaterialAuth } from '@/api/m3';
import { MOCK_IDS, mockError } from '@/api/mocks/m1';
import { MOCK_M3_IDS, mockMaterial, mockUploadTicket } from '@/api/mocks/m3';
import { classifyError } from '@/api/errors';
import { createLogger, type LogSink } from '@/lib/logger';
import type { PutFileRequest, PutFileResult } from '@/platform/upload';

import {
  MAX_ATTEMPTS,
  createUploadQueue,
  type QueuedPage,
  type UploadQueue,
  type UploadState,
} from './upload-queue';

const NOW = Date.parse('2026-12-10T15:00:00.000Z');
const LATER = '2026-12-10T15:10:00.000Z';

const page = (n: number, deleteAfterUpload = true): QueuedPage => ({
  page: { uri: `file:///cache/page-${n}.jpg`, contentType: 'image/jpeg', sizeBytes: 1000 * n },
  deleteAfterUpload,
});

const uploadId = (n: number) => `${n}0000000-0000-4000-8000-00000000000${n}`;

type UploadCall = [MaterialAuth, CreateUploadRequest];
type CreateCall = [MaterialAuth, CreateMaterialRequest, string | undefined];

/** A fake API and storage; `tickets` hands out one ticket per call, numbered from 1. */
function harness(clock = { now: NOW }) {
  let ticketCount = 0;
  const logged: Parameters<LogSink>[0][] = [];
  const createUpload = jest.fn(async (..._args: UploadCall): Promise<M1Result<UploadTicket>> => {
    ticketCount += 1;
    return {
      ok: true,
      data: mockUploadTicket({
        uploadId: uploadId(ticketCount),
        uploadUrl: `https://storage.tutoria.test/upload/${ticketCount}?token=signed`,
        expiresAt: LATER,
      }),
    };
  });
  const createMaterial = jest.fn(async (..._args: CreateCall) => ({
    ok: true as const,
    data: mockMaterial('uploaded'),
  }));
  const put = jest.fn(async (_request: PutFileRequest): Promise<PutFileResult> => ({
    kind: 'response',
    status: 200,
  }));
  const remove = jest.fn(async (_uri: string) => undefined);
  const sleep = jest.fn(async (_ms: number) => undefined);
  let keys = 0;
  const queue = createUploadQueue({
    api: { createUpload, createMaterial } as unknown as Pick<
      M3Api,
      'createUpload' | 'createMaterial'
    >,
    putFile: put,
    deleteFile: remove,
    now: () => clock.now,
    sleep,
    newKey: () => `material-key-${(keys += 1)}`,
    log: createLogger((event) => logged.push(event)),
  });
  return { queue, createUpload, createMaterial, put, remove, sleep, logged };
}

/** Resolves with the first state that is done or paused. */
function settled(queue: UploadQueue): Promise<UploadState> {
  const current = queue.getState();
  if (current.phase === 'done' || current.phase === 'paused') return Promise.resolve(current);
  return new Promise((resolve) => {
    const stop = queue.subscribe((state) => {
      if (state.phase === 'done' || state.phase === 'paused') {
        stop();
        resolve(state);
      }
    });
  });
}

const job = (pages: QueuedPage[], auth: MaterialAuth = 'guardian') => ({
  auth,
  studentId: MOCK_IDS.student,
  pages,
});

const apiError = (error: ApiError) => ({ ok: false as const, error });

describe('M03-R07 upload queue', () => {
  it('M03-AC01 uploads three pages in order and creates the material once', async () => {
    const h = harness();
    const states: UploadState[] = [];
    h.queue.subscribe((state) => states.push(state));

    expect(h.queue.start(job([page(1), page(2), page(3)]))).toBe(true);
    await expect(settled(h.queue)).resolves.toEqual({
      phase: 'done',
      material: mockMaterial('uploaded'),
    });

    expect(h.createUpload.mock.calls.map(([auth, body]) => [auth, body])).toEqual(
      [1, 2, 3].map((n) => [
        'guardian',
        {
          purpose: 'material',
          studentId: MOCK_IDS.student,
          contentType: 'image/jpeg',
          sizeBytes: 1000 * n,
        },
      ]),
    );
    expect(h.put.mock.calls.map(([request]) => [request.uri, request.url])).toEqual(
      [1, 2, 3].map((n) => [
        `file:///cache/page-${n}.jpg`,
        `https://storage.tutoria.test/upload/${n}?token=signed`,
      ]),
    );
    expect(h.put.mock.calls[0]![0].headers).toEqual(mockUploadTicket().headers);
    expect(h.createMaterial).toHaveBeenCalledTimes(1);
    expect(h.createMaterial).toHaveBeenCalledWith(
      'guardian',
      { studentId: MOCK_IDS.student, uploadIds: [uploadId(1), uploadId(2), uploadId(3)] },
      'material-key-1',
    );
    expect(states).toContainEqual({ phase: 'uploading', current: 2, total: 3, progress: 1 / 3 });
    expect(states).toContainEqual({ phase: 'creating', total: 3 });
  });

  it('sends the subject hint and reports progress within a page', async () => {
    const h = harness();
    h.put.mockImplementationOnce(async (request) => {
      request.onProgress?.(500, 1000);
      return { kind: 'response', status: 200 };
    });
    const states: UploadState[] = [];
    h.queue.subscribe((state) => states.push(state));
    h.queue.start({ ...job([page(1), page(2)]), subjectHint: MOCK_M3_IDS.math });
    await settled(h.queue);
    expect(states).toContainEqual({ phase: 'uploading', current: 1, total: 2, progress: 0.25 });
    expect(h.createMaterial.mock.calls[0]![1]).toEqual({
      studentId: MOCK_IDS.student,
      uploadIds: [uploadId(1), uploadId(2)],
      subjectHint: MOCK_M3_IDS.math,
    });
  });

  it('M03-R20 deletes only the files the app created, once the material exists', async () => {
    const h = harness();
    h.queue.start(job([page(1), page(2, false)]));
    await settled(h.queue);
    expect(h.remove).toHaveBeenCalledTimes(1);
    expect(h.remove).toHaveBeenCalledWith('file:///cache/page-1.jpg');
    expect(JSON.stringify(h.logged)).not.toMatch(/file:|storage\.tutoria/);
  });

  it('M03-AC08 keeps the pages when the network drops and resumes from the first page not uploaded', async () => {
    const h = harness();
    h.put
      .mockResolvedValueOnce({ kind: 'response', status: 200 })
      .mockResolvedValueOnce({ kind: 'offline' });

    h.queue.start(job([page(1), page(2), page(3)]));
    await expect(settled(h.queue)).resolves.toEqual({
      phase: 'paused',
      reason: 'offline',
      uploaded: 1,
      total: 3,
    });
    expect(h.remove).not.toHaveBeenCalled();
    // M03-R20: the pause is logged with counts only.
    expect(h.logged).toContainEqual({
      name: 'materials.upload_paused_offline',
      data: { uploadedCount: 1, total: 3 },
    });
    expect(h.queue.start(job([page(4)]))).toBe(false);

    expect(h.queue.retry()).toBe(true);
    await expect(settled(h.queue)).resolves.toMatchObject({ phase: 'done' });
    // Page 1 is not sent again; page 2 reuses its still-valid ticket.
    expect(h.put.mock.calls.map(([request]) => request.uri)).toEqual([
      'file:///cache/page-1.jpg',
      'file:///cache/page-2.jpg',
      'file:///cache/page-2.jpg',
      'file:///cache/page-3.jpg',
    ]);
    expect(h.createUpload).toHaveBeenCalledTimes(3);
    expect(h.createMaterial.mock.calls[0]![1].uploadIds).toEqual([
      uploadId(1),
      uploadId(2),
      uploadId(3),
    ]);
  });

  it('replaces a ticket that expires within a minute before sending', async () => {
    const clock = { now: NOW };
    const h = harness(clock);
    h.put.mockResolvedValueOnce({ kind: 'offline' });
    h.queue.start(job([page(1)]));
    await settled(h.queue);

    // Back online 9.5 minutes later: ticket 1 (expires 15:10) has 30 s left.
    clock.now = Date.parse('2026-12-10T15:09:30.000Z');
    h.queue.retry();
    await expect(settled(h.queue)).resolves.toMatchObject({ phase: 'done' });
    expect(h.createUpload).toHaveBeenCalledTimes(2);
    expect(h.put.mock.calls.map(([request]) => request.url)).toEqual([
      'https://storage.tutoria.test/upload/1?token=signed',
      'https://storage.tutoria.test/upload/2?token=signed',
    ]);
    expect(h.createMaterial.mock.calls[0]![1].uploadIds).toEqual([uploadId(2)]);
  });

  it('retries a refused PUT with a new ticket and backoff, then pauses after 3 attempts', async () => {
    const h = harness();
    h.put.mockResolvedValue({ kind: 'response', status: 403 });
    h.queue.start(job([page(1)]));
    await expect(settled(h.queue)).resolves.toEqual({
      phase: 'paused',
      reason: 'failed',
      uploaded: 0,
      total: 1,
    });
    expect(h.put).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(h.createUpload).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(h.sleep.mock.calls).toEqual([[1_000], [2_000]]);
    expect(h.createMaterial).not.toHaveBeenCalled();
    expect(h.logged).toContainEqual({ name: 'materials.page_put_failed', data: { status: 403 } });
  });

  it('M03-R18 pauses on consent and budget errors, keeping the pages', async () => {
    const consent = harness();
    consent.createMaterial.mockResolvedValueOnce(
      apiError(
        classifyError(
          403,
          mockError('CONSENT_REQUIRED', { consent: 'ai_processing', studentId: MOCK_IDS.student }),
        ),
      ) as never,
    );
    consent.queue.start(job([page(1)]));
    await expect(settled(consent.queue)).resolves.toMatchObject({
      phase: 'paused',
      reason: 'consentRequired',
      uploaded: 1,
    });
    expect(consent.remove).not.toHaveBeenCalled();
    // After the consent, the same create is sent again with the same key.
    consent.queue.retry();
    await expect(settled(consent.queue)).resolves.toMatchObject({ phase: 'done' });
    expect(consent.createMaterial.mock.calls.map(([, , key]) => key)).toEqual([
      'material-key-1',
      'material-key-1',
    ]);
    expect(consent.put).toHaveBeenCalledTimes(1);

    const budget = harness();
    budget.createMaterial.mockResolvedValueOnce(
      apiError(classifyError(402, mockError('AI_BUDGET_EXCEEDED'))) as never,
    );
    budget.queue.start(job([page(1)], 'student'));
    await expect(settled(budget.queue)).resolves.toMatchObject({
      phase: 'paused',
      reason: 'aiBudgetExceeded',
    });
    expect(budget.createUpload.mock.calls[0]![0]).toBe('student');
  });

  it('pauses as rejected when the API refuses a page (size or type)', async () => {
    const h = harness();
    h.createUpload.mockResolvedValueOnce(
      apiError(
        classifyError(422, mockError('VALIDATION', [{ path: ['sizeBytes'], code: 'too_big' }])),
      ),
    );
    h.queue.start(job([page(1)]));
    await expect(settled(h.queue)).resolves.toMatchObject({ phase: 'paused', reason: 'rejected' });
    expect(h.put).not.toHaveBeenCalled();
  });

  it('uploads every page again, once, when the uploads expired before the create', async () => {
    const h = harness();
    h.createMaterial.mockResolvedValueOnce(
      apiError(
        classifyError(
          422,
          mockError('VALIDATION', [{ path: ['uploadIds'], code: 'upload_expired' }]),
        ),
      ) as never,
    );
    h.queue.start(job([page(1), page(2)]));
    await expect(settled(h.queue)).resolves.toMatchObject({ phase: 'done' });
    expect(h.put).toHaveBeenCalledTimes(4);
    expect(h.createMaterial.mock.calls.map(([, body, key]) => [body.uploadIds, key])).toEqual([
      [[uploadId(1), uploadId(2)], 'material-key-1'],
      [[uploadId(3), uploadId(4)], 'material-key-2'],
    ]);
  });

  it('discards a paused job and its app files', async () => {
    const h = harness();
    h.put.mockResolvedValueOnce({ kind: 'offline' });
    h.queue.start(job([page(1), page(2, false)]));
    await settled(h.queue);
    await h.queue.discard();
    expect(h.queue.getState()).toEqual({ phase: 'idle' });
    expect(h.remove.mock.calls).toEqual([['file:///cache/page-1.jpg']]);
    expect(h.queue.retry()).toBe(false);
    expect(h.queue.start(job([page(3)]))).toBe(true);
  });

  it('does not start an empty job', () => {
    expect(harness().queue.start(job([]))).toBe(false);
  });
});
