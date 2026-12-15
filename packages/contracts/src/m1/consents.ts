// Consents and legal documents (BE-AUTH-08, DB-10). Contract change: reviewed by both developers.
import { z } from 'zod';
import { ConsentType, Id, IsoDateTime } from './common.ts';

/** One consent decision as sent by the guardian in onboarding / create student. */
export const ConsentGrant = z
  .object({
    type: ConsentType,
    /** Document version shown to the guardian; must equal the current one (`GET /v1/legal/versions`). */
    version: z.string().min(1).max(20),
    granted: z.boolean(),
  })
  .strict();
export type ConsentGrant = z.infer<typeof ConsentGrant>;

/** `POST /v1/consents` body. `studentId` is required for student consents and forbidden otherwise. */
export const ConsentRequest = ConsentGrant.extend({ studentId: Id.optional() }).strict();
export type ConsentRequest = z.infer<typeof ConsentRequest>;

/** Latest state of one consent (view `current_consents`). */
export const ConsentState = z.object({
  type: ConsentType,
  studentId: Id.nullable(),
  version: z.string(),
  granted: z.boolean(),
  /** When this decision was recorded. */
  decidedAt: IsoDateTime,
  /** Current version of the document; differs from `version` when it must be re-accepted. */
  currentVersion: z.string(),
});
export type ConsentState = z.infer<typeof ConsentState>;

/** `GET /v1/consents` response. */
export const ConsentList = z.object({ consents: z.array(ConsentState) });
export type ConsentList = z.infer<typeof ConsentList>;

/** A required consent that is missing, revoked or granted for an outdated version. */
export const PendingConsent = z.object({
  type: ConsentType,
  studentId: Id.nullable(),
  currentVersion: z.string(),
  reason: z.enum(['missing', 'revoked', 'outdated']),
});
export type PendingConsent = z.infer<typeof PendingConsent>;

export const LegalDocument = z.object({
  type: ConsentType,
  version: z.string(),
  url: z.url(),
});
export type LegalDocument = z.infer<typeof LegalDocument>;

/** `GET /v1/legal/versions` response. */
export const LegalVersions = z.object({ documents: z.array(LegalDocument) });
export type LegalVersions = z.infer<typeof LegalVersions>;
