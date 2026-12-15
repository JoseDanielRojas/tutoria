import type { Material, UploadTicket } from '@tutoria/contracts';
import { useSyncExternalStore } from 'react';

import { appM3 } from '@/api/app';
import type { ApiError } from '@/api/errors';
import { hasValidationCode } from '@/api/m1';
import type { M3Api, MaterialAuth } from '@/api/m3';
import { logger, type Logger } from '@/lib/logger';
import { deleteFile, putFile, type DeleteFile, type PutFile } from '@/platform/upload';

import type { PreparedPage } from './prepare-image';

/** Attempts per page before the queue pauses with "Reintentar" (M03-R07). */
export const MAX_ATTEMPTS = 3;
/** A ticket this close to `expiresAt` is replaced before the `PUT`. */
export const TICKET_MARGIN_MS = 60_000;
/** Waits between attempts of one page. */
export const BACKOFF_MS = [1_000, 2_000] as const;

export interface QueuedPage {
  page: PreparedPage;
  /** A file the app created (prepared photo, cached PDF): deleted once the material exists. */
  deleteAfterUpload: boolean;
}

export interface UploadJob {
  auth: MaterialAuth;
  studentId: string;
  subjectHint?: string;
  pages: QueuedPage[];
}

/** Why the queue stopped; the screens turn it into a sentence and "Reintentar". */
export type PauseReason =
  'offline' | 'consentRequired' | 'aiBudgetExceeded' | 'rejected' | 'failed';

/** What the screens show (ids and counts only). */
export type UploadState =
  | { phase: 'idle' }
  /** `current` is 1-based ("Subiendo página 2 de 3"); `progress` is the whole job, 0..1. */
  | { phase: 'uploading'; current: number; total: number; progress: number }
  | { phase: 'creating'; total: number }
  | { phase: 'done'; material: Material }
  | { phase: 'paused'; reason: PauseReason; uploaded: number; total: number };

export interface UploadQueue {
  /** Starts a job; `false` when another one is still pending (uploading or paused). */
  start(job: UploadJob): boolean;
  /** Resumes a paused job from the first page not uploaded (M03-AC08). */
  retry(): boolean;
  /** Drops the pending job and its app-created files. */
  discard(): Promise<void>;
  getState(): UploadState;
  subscribe(listener: (state: UploadState) => void): () => void;
}

export interface UploadQueueDeps {
  api?: Pick<M3Api, 'createUpload' | 'createMaterial'>;
  putFile?: PutFile;
  deleteFile?: DeleteFile;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** An `Idempotency-Key` for `POST /v1/materials` (8-128 of `A-Z a-z 0-9 _ -`). */
  newKey?: () => string;
  log?: Logger;
}

interface PageSlot {
  queued: QueuedPage;
  ticket: UploadTicket | null;
  uploaded: boolean;
}

interface Pending {
  job: UploadJob;
  slots: PageSlot[];
  /** Kept across retries so a repeated create returns the same material (BE-X-08). */
  idempotencyKey: string;
}

/** A step's outcome: go on, try the page again, or stop with a reason. */
type Step = { kind: 'ok' } | { kind: 'again' } | { kind: 'pause'; reason: PauseReason };

/** Errors that stop the queue at once; anything else is worth another attempt. */
function pauseFor(error: ApiError): PauseReason | null {
  switch (error.kind) {
    case 'offline':
      return 'offline';
    case 'consentRequired':
      return 'consentRequired';
    case 'aiBudgetExceeded':
      return 'aiBudgetExceeded';
    case 'validation':
    case 'forbidden':
    case 'notFound':
    case 'unauthorized':
    case 'deviceRevoked':
      return 'rejected';
    default:
      return null;
  }
}

const defaultKey = () =>
  `material-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The upload queue (M03-R07, design *Upload queue*). It owns one pending material for the app's
 * session, so leaving the screen does not stop it: per page `POST /v1/uploads` → `PUT` to the
 * signed URL → then `POST /v1/materials` with the uploads in page order. A ticket close to expiry
 * is replaced; a page is tried `MAX_ATTEMPTS` times with backoff; offline, consent and budget
 * errors pause at once and keep the pages. Once the material exists, the files the app created
 * are deleted (M03-R20). Logs carry counts and kinds, never URIs or signed URLs.
 */
export function createUploadQueue({
  api = appM3,
  putFile: put = putFile,
  deleteFile: remove = deleteFile,
  now = Date.now,
  sleep = realSleep,
  newKey = defaultKey,
  log = logger,
}: UploadQueueDeps = {}): UploadQueue {
  let state: UploadState = { phase: 'idle' };
  let pending: Pending | null = null;
  let running = false;
  const listeners = new Set<(next: UploadState) => void>();

  function set(next: UploadState) {
    state = next;
    listeners.forEach((listener) => listener(next));
  }

  const uploadedCount = (p: Pending) => p.slots.filter((slot) => slot.uploaded).length;

  function pause(p: Pending, reason: PauseReason) {
    const uploaded = uploadedCount(p);
    log.event(`materials.upload_paused_${reason.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`, {
      uploadedCount: uploaded,
      total: p.slots.length,
    });
    set({ phase: 'paused', reason, uploaded, total: p.slots.length });
  }

  async function ensureTicket(p: Pending, slot: PageSlot): Promise<Step> {
    const fresh = slot.ticket && Date.parse(slot.ticket.expiresAt) - now() > TICKET_MARGIN_MS;
    if (fresh) return { kind: 'ok' };
    const { page } = slot.queued;
    const result = await api.createUpload(p.job.auth, {
      purpose: 'material',
      studentId: p.job.studentId,
      contentType: page.contentType,
      sizeBytes: page.sizeBytes,
    });
    if (result.ok) {
      slot.ticket = result.data;
      return { kind: 'ok' };
    }
    const reason = pauseFor(result.error);
    return reason ? { kind: 'pause', reason } : { kind: 'again' };
  }

  async function sendPage(p: Pending, index: number): Promise<Step> {
    const slot = p.slots[index]!;
    const total = p.slots.length;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      if (attempt > 1) await sleep(BACKOFF_MS[Math.min(attempt - 2, BACKOFF_MS.length - 1)]!);
      set({ phase: 'uploading', current: index + 1, total, progress: index / total });

      const ticketed = await ensureTicket(p, slot);
      if (ticketed.kind === 'pause') return ticketed;
      if (ticketed.kind === 'again' || !slot.ticket) continue;

      const sent = await put({
        uri: slot.queued.page.uri,
        url: slot.ticket.uploadUrl,
        headers: slot.ticket.headers,
        onProgress: (bytes, of) => {
          const fraction = of > 0 ? Math.min(bytes / of, 1) : 0;
          set({
            phase: 'uploading',
            current: index + 1,
            total,
            progress: (index + fraction) / total,
          });
        },
      });
      if (sent.kind === 'offline') return { kind: 'pause', reason: 'offline' };
      if (sent.status >= 200 && sent.status < 300) {
        slot.uploaded = true;
        return { kind: 'ok' };
      }
      // A refused signed URL (expired or used): ask for a new ticket on the next attempt.
      log.event('materials.page_put_failed', { status: sent.status });
      slot.ticket = null;
    }
    return { kind: 'pause', reason: 'failed' };
  }

  async function create(p: Pending): Promise<Step | { kind: 'created'; material: Material }> {
    set({ phase: 'creating', total: p.slots.length });
    const result = await api.createMaterial(
      p.job.auth,
      {
        studentId: p.job.studentId,
        uploadIds: p.slots.map((slot) => slot.ticket!.uploadId),
        ...(p.job.subjectHint === undefined ? {} : { subjectHint: p.job.subjectHint }),
      },
      p.idempotencyKey,
    );
    if (result.ok) return { kind: 'created', material: result.data };
    if (hasValidationCode(result.error, 'upload_expired')) return { kind: 'again' };
    return { kind: 'pause', reason: pauseFor(result.error) ?? 'failed' };
  }

  async function cleanUp(p: Pending) {
    await Promise.all(
      p.slots
        .filter((slot) => slot.queued.deleteAfterUpload)
        .map((slot) => remove(slot.queued.page.uri).catch(() => undefined)),
    );
  }

  async function run(p: Pending) {
    running = true;
    try {
      for (let round = 0; round < 2; round += 1) {
        for (let index = 0; index < p.slots.length; index += 1) {
          if (p.slots[index]!.uploaded) continue;
          const step = await sendPage(p, index);
          if (step.kind === 'pause') return pause(p, step.reason);
          if (step.kind !== 'ok') return pause(p, 'failed');
        }
        const created = await create(p);
        if (created.kind === 'created') {
          pending = null;
          await cleanUp(p);
          log.event('materials.created', { materialId: created.material.id });
          return set({ phase: 'done', material: created.material });
        }
        if (created.kind === 'pause') return pause(p, created.reason);
        // `upload_expired`: the storage objects are gone; upload every page again, once, with a
        // new key because the body changes.
        p.slots.forEach((slot) => {
          slot.uploaded = false;
          slot.ticket = null;
        });
        p.idempotencyKey = newKey();
      }
      return pause(p, 'failed');
    } finally {
      running = false;
    }
  }

  return {
    start(job) {
      if (pending || running || job.pages.length === 0) return false;
      pending = {
        job,
        slots: job.pages.map((queued) => ({ queued, ticket: null, uploaded: false })),
        idempotencyKey: newKey(),
      };
      void run(pending);
      return true;
    },
    retry() {
      if (!pending || running || state.phase !== 'paused') return false;
      void run(pending);
      return true;
    },
    async discard() {
      if (running) return;
      const dropped = pending;
      pending = null;
      if (dropped) await cleanUp(dropped);
      set({ phase: 'idle' });
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The app's queue: one pending material per app session, shared by every screen. */
export const uploadQueue = createUploadQueue();

/** The queue's state for a screen; screens come and go while the queue keeps running. */
export function useUploadState(queue: UploadQueue = uploadQueue): UploadState {
  return useSyncExternalStore(queue.subscribe, queue.getState, queue.getState);
}
