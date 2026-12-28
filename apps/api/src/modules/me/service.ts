import {
  DEFAULT_LOCALE,
  Locale,
  type GuardianMe,
  type MeResponse,
  type SetupStatus,
  type StudentMe,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import { sql } from 'kysely';
import type { ApiDeps } from '../../deps.ts';
import type { AuthContext, GuardianAuth, StudentAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { consentsForStudent } from '../auth/privileged/consents.ts';
import { pendingConsents } from '../consents/pending.ts';
import { currentConsents } from '../consents/repo.ts';
import { listStudents, type Tx } from '../students/repo.ts';

/** `GET /v1/me` before onboarding (M01-R03): 200 with empty state, not 404. */
export const NO_PROFILE_ME: GuardianMe = {
  kind: 'guardian',
  profile: null,
  family: null,
  students: [],
  pendingConsents: [],
  setup: null,
};

const hhmm = (t: string): string => t.slice(0, 5);

/** `locale` columns are free text in the DB (default `es-CR`); the contract is an enum. */
export function asLocale(value: string): Locale {
  const parsed = Locale.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_LOCALE;
}

async function exists(query: Promise<unknown>): Promise<boolean> {
  return (await query) !== undefined;
}

/** Setup checklist flags [BE-AUTH-11]. */
async function setupStatus(tx: Tx, profileId: string): Promise<SetupStatus> {
  const [availability, connection, event, device, push] = await Promise.all([
    exists(tx.selectFrom('study_availability').select('id').limit(1).executeTakeFirst()),
    exists(tx.selectFrom('calendar_connections').select('id').limit(1).executeTakeFirst()),
    exists(tx.selectFrom('school_events').select('id').limit(1).executeTakeFirst()),
    exists(
      tx
        .selectFrom('devices')
        .select('id')
        .where('revoked_at', 'is', null)
        .limit(1)
        .executeTakeFirst(),
    ),
    exists(
      tx
        .selectFrom('push_tokens')
        .select('id')
        .where('profile_id', '=', profileId)
        .where('disabled_at', 'is', null)
        .limit(1)
        .executeTakeFirst(),
    ),
  ]);
  return {
    availability,
    calendar: connection || event,
    studentModeDevice: device,
    notifications: push,
  };
}

/** Guardian `me` inside an existing user-context transaction. */
export async function guardianMeTx(
  tx: Tx,
  auth: Pick<GuardianAuth, 'profileId' | 'familyId'>,
): Promise<GuardianMe> {
  const profile = await tx
    .selectFrom('profiles')
    .select([
      'id',
      'display_name',
      'email',
      'locale',
      'is_family_owner',
      sql<boolean>`pin_hash is not null`.as('has_pin'),
    ])
    .where('id', '=', auth.profileId)
    .executeTakeFirst();
  const family = await tx
    .selectFrom('families')
    .selectAll()
    .where('id', '=', auth.familyId)
    .executeTakeFirst();
  if (!profile || !family) throw new AppError('UNAUTHORIZED');
  const students = await listStudents(tx);
  const consents = await currentConsents(tx);
  return {
    kind: 'guardian',
    profile: {
      id: profile.id,
      displayName: profile.display_name,
      email: profile.email,
      locale: asLocale(profile.locale),
      isFamilyOwner: profile.is_family_owner,
      hasPin: profile.has_pin,
    },
    family: {
      id: family.id,
      name: family.name,
      countryCode: family.country_code,
      timezone: family.timezone,
      locale: asLocale(family.locale),
      quietHoursStart: hhmm(family.quiet_hours_start),
      quietHoursEnd: hhmm(family.quiet_hours_end),
    },
    students,
    pendingConsents: pendingConsents(
      consents,
      students.map((s) => s.id),
    ),
    setup: await setupStatus(tx, auth.profileId),
  };
}

async function studentMe(api: ApiDeps, auth: StudentAuth): Promise<StudentMe> {
  const { student, family } = await withUserContext(api.db, auth.claims, async (tx) => ({
    student: (await listStudents(tx, auth.studentId))[0],
    family: await tx
      .selectFrom('families')
      .select(['id', 'name', 'timezone', 'locale'])
      .where('id', '=', auth.familyId)
      .executeTakeFirst(),
  }));
  if (!student || !family) throw new AppError('UNAUTHORIZED');
  const consents = await consentsForStudent(api.db, auth.familyId, auth.studentId);
  return {
    kind: 'student',
    student,
    family: { ...family, locale: asLocale(family.locale) },
    // A student is blocked only by its own consents; account consents are the guardian's.
    pendingConsents: pendingConsents(consents, [auth.studentId], false),
  };
}

/** `GET /v1/me` [BE-AUTH-07, BE-AUTH-11]. */
export async function getMe(api: ApiDeps, auth: AuthContext): Promise<MeResponse> {
  switch (auth.kind) {
    case 'new_guardian':
      return NO_PROFILE_ME;
    case 'guardian':
      return withUserContext(api.db, auth.claims, (tx) => guardianMeTx(tx, auth));
    case 'student':
      return studentMe(api, auth);
    case 'admin':
      throw new AppError('FORBIDDEN');
  }
}
