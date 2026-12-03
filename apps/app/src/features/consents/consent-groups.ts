import type { ConsentType } from '@/features/guard/blocking-errors';
import type { LegalDocument } from '@/features/onboarding/onboarding-api';

import type { ConsentState, ConsentStudent } from './consents-api';

/** Account consents, then the ones every student needs, in display order (M01-R04, M01-R05). */
export const ACCOUNT_CONSENT_TYPES = ['terms', 'privacy_policy'] as const;
export const STUDENT_CONSENT_TYPES = ['minor_profile', 'ai_processing'] as const;

/**
 * Where one consent stands, as the API decides it (BE-X-05):
 * - `granted`: given for the current document version;
 * - `outdated`: given for an older version, so it must be accepted again;
 * - `revoked`: the latest decision withdrew it;
 * - `missing`: never decided.
 */
export type ConsentStatus = 'granted' | 'outdated' | 'revoked' | 'missing';

export interface ConsentItem {
  type: ConsentType;
  studentId: string | null;
  status: ConsentStatus;
  /** The latest decision, when there is one. */
  state: ConsentState | null;
  /** Version to send with a grant or a revocation; null when no source knows it. */
  currentVersion: string | null;
  /** Full text for "Leer completo". */
  url: string | null;
}

export interface ConsentGroup {
  /** Null for the account group. */
  student: ConsentStudent | null;
  items: ConsentItem[];
}

function statusOf(state: ConsentState | undefined): ConsentStatus {
  if (!state) return 'missing';
  if (!state.granted) return 'revoked';
  return state.version === state.currentVersion ? 'granted' : 'outdated';
}

/**
 * The account group, then one group per student, each with every required consent: a consent
 * with no decision yet shows as `missing` rather than disappearing.
 */
export function buildConsentGroups(
  consents: readonly ConsentState[],
  students: readonly ConsentStudent[],
  documents: readonly LegalDocument[],
): ConsentGroup[] {
  const item = (type: ConsentType, studentId: string | null): ConsentItem => {
    const state = consents.find((c) => c.type === type && c.studentId === studentId);
    const doc = documents.find((d) => d.type === type);
    return {
      type,
      studentId,
      status: statusOf(state),
      state: state ?? null,
      currentVersion: doc?.version ?? state?.currentVersion ?? null,
      url: doc?.url ?? null,
    };
  };
  return [
    { student: null, items: ACCOUNT_CONSENT_TYPES.map((type) => item(type, null)) },
    ...students.map((student) => ({
      student,
      items: STUDENT_CONSENT_TYPES.map((type) => item(type, student.id)),
    })),
  ];
}
