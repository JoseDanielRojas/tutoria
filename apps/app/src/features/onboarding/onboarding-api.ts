import { appM1 } from '@/api/app';
import { dataOf, offlineOrUnknown, type M1Api } from '@/api/m1';

/** The onboarding calls the consents step needs (M01-R04). */
export type AccountConsentType = 'terms' | 'privacy_policy';

/** `LegalDocument` in the contract, with `type` open so screens can skip later modules' types. */
export interface LegalDocument {
  type: string;
  version: string;
  url: string;
}

export interface ConsentGrant {
  type: AccountConsentType;
  version: string;
  granted: boolean;
}

export interface CreateFamilyRequest {
  familyName: string;
  timezone: string;
  consents: ConsentGrant[];
}

/** What the screen can show after `POST /v1/onboarding` fails (M01 design, error mapping). */
export type CreateFamilyError =
  /** `CONFLICT` `profile_exists`: the family already exists, so the guard re-routes. */
  | 'alreadyCreated'
  /** `VALIDATION`: e.g. a document version changed while the screen was open. */
  | 'validation'
  | 'offline'
  | 'unknown';

export type CreateFamilyResult = { ok: true } | { ok: false; error: CreateFamilyError };

export interface OnboardingApi {
  /** `GET /v1/legal/versions`. Rejects when the documents cannot be loaded. */
  getLegalDocuments(): Promise<LegalDocument[]>;
  /** `POST /v1/onboarding`: creates the family and records the account consents. */
  createFamily(request: CreateFamilyRequest): Promise<CreateFamilyResult>;
}

/**
 * `GET /v1/legal/versions` and `POST /v1/onboarding` (BE-AUTH-01, BE-AUTH-08). `CONFLICT` means
 * the profile exists already (`profile_exists`), so the guard re-routes.
 */
export function createOnboardingApi(m1: M1Api): OnboardingApi {
  return {
    getLegalDocuments: async () => (await dataOf(m1.legalVersions())).documents,
    async createFamily(request) {
      const result = await m1.onboard(request);
      if (result.ok) return { ok: true };
      const { error } = result;
      if (error.kind === 'conflict') return { ok: false, error: 'alreadyCreated' };
      if (error.kind === 'validation') return { ok: false, error: 'validation' };
      return { ok: false, error: offlineOrUnknown(error) };
    },
  };
}

export const onboardingApi = createOnboardingApi(appM1);
