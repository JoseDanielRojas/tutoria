// Shared building blocks for the M1 (accounts, profiles, consent) contract.
// Contract change: reviewed by both developers (CLAUDE.md).
import { z } from 'zod';

/** Postgres uuid (any 8-4-4-4-12 hex, not only RFC 4122 variants). */
export const Id = z.guid();

/** ISO-8601 UTC timestamp as sent by the API [BE-X-09]. */
export const IsoDateTime = z.iso.datetime({ offset: true });

/** Calendar date `YYYY-MM-DD`. */
export const IsoDate = z.iso.date();

/**
 * A 4-6 digit PIN (students BE-AUTH-03, guardians BE-AUTH-09). Only ever sent from the app to
 * the API; never part of a response.
 */
export const Pin = z.string().regex(/^\d{4,6}$/, 'PIN must be 4-6 digits');

/** Consent document types (DB `consent_type`). */
export const ConsentType = z.enum([
  'terms',
  'privacy_policy',
  'minor_profile',
  'ai_processing',
  'calendar_access',
  'email_access',
]);
export type ConsentType = z.infer<typeof ConsentType>;

/** Consents given per family (account level). */
export const FAMILY_CONSENT_TYPES = [
  'terms',
  'privacy_policy',
  'calendar_access',
  'email_access',
] as const satisfies readonly ConsentType[];

/** Consents given per student. */
export const STUDENT_CONSENT_TYPES = [
  'minor_profile',
  'ai_processing',
] as const satisfies readonly ConsentType[];

/** Required at onboarding (BE-AUTH-01). */
export const REQUIRED_ACCOUNT_CONSENTS = [
  'terms',
  'privacy_policy',
] as const satisfies readonly ConsentType[];

/** Required for a student to use the tutor (BE-X-05). */
export const REQUIRED_STUDENT_CONSENTS = [
  'minor_profile',
  'ai_processing',
] as const satisfies readonly ConsentType[];

/**
 * Illustrated avatar set (M01-R05). `students.avatar` stores one of these ids; the API rejects
 * anything else with `VALIDATION` (BE-AUTH-02). Placeholders until the illustrations land.
 */
export const AVATAR_IDS = [
  'avatar-01',
  'avatar-02',
  'avatar-03',
  'avatar-04',
  'avatar-05',
  'avatar-06',
  'avatar-07',
  'avatar-08',
  'avatar-09',
  'avatar-10',
  'avatar-11',
  'avatar-12',
] as const;
export const AvatarId = z.enum(AVATAR_IDS);
export type AvatarId = z.infer<typeof AvatarId>;

/**
 * Student interests (M01-R05). Fixed list: each id has one cover illustration per subject, so
 * adding one needs new art and a PR reviewed by both developers. Labels (picker and chip) live in
 * `packages/i18n` under `interests.<id>.label` / `interests.<id>.chip`. DB check: DB-18.
 */
export const INTEREST_IDS = [
  'soccer',
  'animals',
  'space',
  'dinosaurs',
  'music',
  'art',
  'video-games',
  'cooking',
  'nature',
  'robots',
  'dance',
  'superheroes',
] as const;
export const InterestId = z.enum(INTEREST_IDS);
export type InterestId = z.infer<typeof InterestId>;
export const MAX_STUDENT_INTERESTS = 3;

/**
 * UI/content locales. Mirrors `SUPPORTED_LOCALES` in `packages/i18n` (change both together).
 * The DB default for `profiles.locale` and `families.locale` is `es-CR`; the API maps any other
 * stored value to `DEFAULT_LOCALE`.
 */
export const LOCALES = ['es-CR', 'en'] as const;
export const Locale = z.enum(LOCALES);
export type Locale = z.infer<typeof Locale>;
export const DEFAULT_LOCALE: Locale = 'es-CR';

export const SchoolLevel = z.enum(['primary', 'secondary', 'advanced']);
export type SchoolLevel = z.infer<typeof SchoolLevel>;

export const DevicePlatform = z.enum(['ios', 'android', 'web']);
export type DevicePlatform = z.infer<typeof DevicePlatform>;

/** IANA timezone name, e.g. `America/Costa_Rica`. */
export const TimeZone = z
  .string()
  .min(1)
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown IANA timezone');
