/**
 * Onboarding calls the consents step needs. The shapes mirror `packages/contracts` in #8
 * (`LegalDocument`, `ConsentGrant`, `OnboardingRequest`); task 1 replaces them with the contract
 * types and implements this interface with the generated API client.
 */
export type AccountConsentType = 'terms' | 'privacy_policy';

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

/** Until the API client exists (task 1), the step shows its load-error state. */
export const pendingOnboardingApi: OnboardingApi = {
  getLegalDocuments: () =>
    Promise.reject(new Error('GET /v1/legal/versions arrives with the API client (M01 task 1)')),
  createFamily: async () => ({ ok: false, error: 'unknown' }),
};
