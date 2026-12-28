// Shared pieces of the material jobs (specs/backend.md §5, §14). Workers use the service role
// and filter every query by family_id (DB-04). Logs carry ids, codes and counts only.
import { isAiError, type AiClient, type AiErrorKind, type Embedder } from '@tutoria/ai';
import { Id, type MaterialErrorCode } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { z } from 'zod';
import type { JobQueue } from '../lib/jobs.ts';
import type { Logger } from '../lib/logger.ts';
import type { ObjectStorage } from '../lib/storage.ts';
import { consentsForStudent } from '../modules/auth/privileged/consents.ts';
import { hasConsent } from '../modules/consents/pending.ts';

export interface JobDeps {
  db: Db;
  logger: Logger;
  storage: ObjectStorage;
  ai: AiClient;
  embedder: Embedder;
  jobs: JobQueue;
  now: () => Date;
}

/** pg-boss attempt metadata: `retryCount` of `retryLimit` (§14: retry 3). */
export interface JobAttempt {
  retryCount: number;
  retryLimit: number;
  signal?: AbortSignal;
}

export const MaterialJobData = z.object({ materialId: Id, familyId: Id }).strict();
export type MaterialJobData = z.infer<typeof MaterialJobData>;

/** A failure that must not be retried (the code is stored in `materials.error`). */
export class JobFailure extends Error {
  constructor(readonly code: MaterialErrorCode) {
    super(code);
    this.name = 'JobFailure';
  }
}

const TRANSIENT_AI_ERRORS: ReadonlySet<AiErrorKind> = new Set([
  'rate_limited',
  'overloaded',
  'server_error',
  'timeout',
  'connection',
]);

/** An AI outage worth retrying later (as opposed to a bad answer, a refusal or the budget). */
export function isTransientAiError(err: unknown): boolean {
  return isAiError(err) && TRANSIENT_AI_ERRORS.has(err.kind);
}

export interface FailureDecision {
  code: MaterialErrorCode;
  retry: boolean;
}

/**
 * Maps an error to a stored code and whether pg-boss should retry. The AI client already
 * retried 429/5xx (BE-AI-02); a still-failing outage gets another job attempt (§14 retry 3).
 */
export function classifyFailure(err: unknown, attempt: JobAttempt): FailureDecision {
  let code: MaterialErrorCode = 'INTERNAL';
  let retryable = true;
  if (err instanceof JobFailure) {
    code = err.code;
    retryable = false;
  } else if (isAiError(err)) {
    code = err.code === 'AI_BUDGET_EXCEEDED' ? 'AI_BUDGET_EXCEEDED' : 'AI_UNAVAILABLE';
    // Only outages get another (paid) attempt; a bad or refused answer is final.
    retryable = err.code !== 'AI_BUDGET_EXCEEDED' && isTransientAiError(err);
  }
  return { code, retry: retryable && attempt.retryCount < attempt.retryLimit };
}

/** BE-X-05: AI processing of a student's material needs `minor_profile` and `ai_processing`. */
export async function assertAiConsents(db: Db, familyId: string, studentId: string): Promise<void> {
  const rows = await consentsForStudent(db, familyId, studentId);
  if (
    !hasConsent(rows, 'minor_profile', studentId) ||
    !hasConsent(rows, 'ai_processing', studentId)
  ) {
    throw new JobFailure('CONSENT_REQUIRED');
  }
}
