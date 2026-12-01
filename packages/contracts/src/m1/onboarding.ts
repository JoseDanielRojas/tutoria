// Onboarding and the caller's identity (BE-AUTH-01, BE-AUTH-07, BE-AUTH-11).
// Contract change: reviewed by both developers.
import { z } from 'zod';
import { Id, TimeZone } from './common.ts';
import { ConsentGrant, PendingConsent } from './consents.ts';
import { Student } from './students.ts';

/** `POST /v1/onboarding` body. `consents` must grant `terms` and `privacy_policy`. */
export const OnboardingRequest = z
  .object({
    familyName: z.string().trim().min(1).max(80),
    timezone: TimeZone,
    consents: z.array(ConsentGrant).min(2).max(6),
    /** Guardian display name; defaults to the name in the Supabase user metadata, if any. */
    displayName: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export type OnboardingRequest = z.infer<typeof OnboardingRequest>;

export const GuardianProfile = z.object({
  id: Id,
  displayName: z.string(),
  email: z.string(),
  locale: z.string(),
  isFamilyOwner: z.boolean(),
  /** Whether the guardian PIN is set (M01-R09). The hash never leaves the server. */
  hasPin: z.boolean(),
});
export type GuardianProfile = z.infer<typeof GuardianProfile>;

/** Time of day `HH:MM`. */
const TimeOfDay = z.string().regex(/^\d{2}:\d{2}$/);

export const Family = z.object({
  id: Id,
  name: z.string(),
  countryCode: z.string(),
  timezone: z.string(),
  locale: z.string(),
  quietHoursStart: TimeOfDay,
  quietHoursEnd: TimeOfDay,
});
export type Family = z.infer<typeof Family>;

/** "Completa la configuración" flags (BE-AUTH-11, M01-R07). */
export const SetupStatus = z.object({
  availability: z.boolean(),
  calendar: z.boolean(),
  studentModeDevice: z.boolean(),
  notifications: z.boolean(),
});
export type SetupStatus = z.infer<typeof SetupStatus>;

/**
 * Guardian `GET /v1/me`. Before onboarding `profile`, `family` and `setup` are null and the
 * lists are empty (M01-R03).
 */
export const GuardianMe = z.object({
  kind: z.literal('guardian'),
  profile: GuardianProfile.nullable(),
  family: Family.nullable(),
  students: z.array(Student),
  pendingConsents: z.array(PendingConsent),
  setup: SetupStatus.nullable(),
});
export type GuardianMe = z.infer<typeof GuardianMe>;

/** Family as visible to a student (no guardian settings). */
export const StudentFamily = Family.pick({ id: true, name: true, timezone: true, locale: true });
export type StudentFamily = z.infer<typeof StudentFamily>;

/** Student `GET /v1/me`. `pendingConsents` lists what blocks this student (M01-R16). */
export const StudentMe = z.object({
  kind: z.literal('student'),
  student: Student,
  family: StudentFamily,
  pendingConsents: z.array(PendingConsent),
});
export type StudentMe = z.infer<typeof StudentMe>;

/** `GET /v1/me` response (BE-AUTH-07). */
export const MeResponse = z.discriminatedUnion('kind', [GuardianMe, StudentMe]);
export type MeResponse = z.infer<typeof MeResponse>;

/** `POST /v1/onboarding` response (201): the guardian `me` after creation. */
export const OnboardingResponse = GuardianMe;
export type OnboardingResponse = z.infer<typeof OnboardingResponse>;
