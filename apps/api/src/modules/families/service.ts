import type { Family, UpdateFamilyRequest } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { asLocale } from '../me/service.ts';

const hhmm = (t: string): string => t.slice(0, 5);

/**
 * `PATCH /v1/families/me` (BE-X-09): name, timezone and quiet hours. Day-based logic (plans,
 * quiet hours, reminders) reads the new values on its next run.
 */
export async function updateFamily(
  api: ApiDeps,
  auth: GuardianAuth,
  body: UpdateFamilyRequest,
): Promise<Family> {
  const patch = {
    ...(body.name === undefined ? {} : { name: body.name }),
    ...(body.timezone === undefined ? {} : { timezone: body.timezone }),
    ...(body.quietHoursStart === undefined ? {} : { quiet_hours_start: body.quietHoursStart }),
    ...(body.quietHoursEnd === undefined ? {} : { quiet_hours_end: body.quietHoursEnd }),
  };
  const family = await withUserContext(api.db, auth.claims, (tx) =>
    tx
      .updateTable('families')
      .set(patch)
      .where('id', '=', auth.familyId)
      .returningAll()
      .executeTakeFirst(),
  );
  if (!family) throw new AppError('NOT_FOUND');
  api.logger.info({ familyId: auth.familyId, fields: Object.keys(patch) }, 'family updated');
  return {
    id: family.id,
    name: family.name,
    countryCode: family.country_code,
    timezone: family.timezone,
    locale: asLocale(family.locale),
    quietHoursStart: hhmm(family.quiet_hours_start),
    quietHoursEnd: hhmm(family.quiet_hours_end),
  };
}
