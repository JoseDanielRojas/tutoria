import type { ConsentType } from '@tutoria/contracts';

import { appM1 } from '@/api/app';
import { dataOf, hasValidationCode, offlineOrUnknown, type M1Api } from '@/api/m1';
import type { LegalDocument } from '@/features/onboarding/onboarding-api';

/**
 * `ConsentState` in the contract (#8): the latest decision for one consent of the family (the
 * view `current_consents`). `type` stays a string: the contract also has consents of later
 * modules (`calendar_access`, `email_access`) that this screen does not show yet.
 */
export interface ConsentState {
  type: string;
  studentId: string | null;
  /** Version the guardian decided on. */
  version: string;
  granted: boolean;
  /** When the decision was recorded (ISO 8601 instant). */
  decidedAt: string;
  /** Current version of the document; differs from `version` when it must be accepted again. */
  currentVersion: string;
}

/** `ConsentRequest`: a grant or a revocation (`granted: false`), always for the current version. */
export interface ConsentRequest {
  type: string;
  version: string;
  granted: boolean;
  /** Required for per-student consents, forbidden for account consents. */
  studentId?: string;
}

/** A student as this screen needs it (`Student` in `GET /v1/students`). */
export interface ConsentStudent {
  id: string;
  displayName: string;
}

export type ConsentsError =
  /** `VALIDATION` `outdated_version`: the document changed while the screen was open. */
  'outdated' | 'offline' | 'unknown';

export type RecordConsentResult =
  { ok: true; state: ConsentState } | { ok: false; error: ConsentsError };

/**
 * Consents in Ajustes (M01-R15):
 * - `listConsents`: `GET /v1/consents` (`ConsentList`);
 * - `listStudents`: `GET /v1/students` (`StudentList`), for the per-student groups;
 * - `getLegalDocuments`: `GET /v1/legal/versions`, for the current versions and "Leer completo";
 * - `record`: `POST /v1/consents`, which answers the new `ConsentState`.
 * The three reads reject when they cannot load.
 */
export interface ConsentsApi {
  listConsents(): Promise<ConsentState[]>;
  listStudents(): Promise<ConsentStudent[]>;
  getLegalDocuments(): Promise<LegalDocument[]>;
  record(request: ConsentRequest): Promise<RecordConsentResult>;
}

/** The screen only sends the types it shows; the contract checks the rest. */
const asConsentType = (type: string) => type as ConsentType;

export function createConsentsApi(m1: M1Api): ConsentsApi {
  return {
    listConsents: async () => (await dataOf(m1.listConsents())).consents,
    listStudents: async () =>
      (await dataOf(m1.listStudents())).students.map(({ id, displayName }) => ({
        id,
        displayName,
      })),
    getLegalDocuments: async () => (await dataOf(m1.legalVersions())).documents,
    async record({ type, ...request }) {
      const result = await m1.recordConsent({ ...request, type: asConsentType(type) });
      if (result.ok) return { ok: true, state: result.data };
      if (hasValidationCode(result.error, 'outdated_version')) {
        return { ok: false, error: 'outdated' };
      }
      return { ok: false, error: offlineOrUnknown(result.error) };
    },
  };
}

export const consentsApi = createConsentsApi(appM1);
