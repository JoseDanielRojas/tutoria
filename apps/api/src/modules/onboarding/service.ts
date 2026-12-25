import { randomUUID } from 'node:crypto';
import {
  FAMILY_CONSENT_TYPES,
  REQUIRED_ACCOUNT_CONSENTS,
  type GuardianMe,
  type OnboardingRequest,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { NewGuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { PG, pgErrorCode } from '../../lib/pg-errors.ts';
import type { ConsentEvidence } from '../../lib/request-meta.ts';
import { validateGrants } from '../consents/pending.ts';
import { insertConsents } from '../consents/repo.ts';
import { guardianMeTx } from '../me/service.ts';

/**
 * `POST /v1/onboarding` [BE-AUTH-01]: family + owner profile + account consents in one
 * transaction, under RLS with the new family's id in the claims.
 */
export async function onboard(
  api: ApiDeps,
  auth: NewGuardianAuth,
  body: OnboardingRequest,
  evidence: ConsentEvidence,
): Promise<GuardianMe> {
  validateGrants(body.consents, FAMILY_CONSENT_TYPES);
  for (const type of REQUIRED_ACCOUNT_CONSENTS) {
    if (!body.consents.some((g) => g.type === type && g.granted)) {
      throw new AppError('VALIDATION', undefined, 'Required consent not granted', [
        { path: ['consents'], code: `required_${type}` },
      ]);
    }
  }

  const familyId = randomUUID();
  const claims = { sub: auth.authUserId, app_role: 'guardian', family_id: familyId } as const;
  try {
    return await withUserContext(api.db, claims, async (tx) => {
      await tx
        .insertInto('families')
        .values({ id: familyId, name: body.familyName, timezone: body.timezone })
        .execute();
      const profile = await tx
        .insertInto('profiles')
        .values({
          auth_user_id: auth.authUserId,
          family_id: familyId,
          role: 'guardian',
          display_name: body.displayName ?? auth.metadataName ?? '',
          email: auth.email ?? '',
          is_family_owner: true,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await insertConsents(
        tx,
        body.consents.map((g) => ({
          familyId,
          studentId: null,
          type: g.type,
          version: g.version,
          granted: g.granted,
          grantedBy: profile.id,
          ...evidence,
        })),
      );
      return guardianMeTx(tx, { profileId: profile.id, familyId });
    });
  } catch (err) {
    // Concurrent second call for the same user: profiles.auth_user_id is unique.
    if (pgErrorCode(err) === PG.uniqueViolation) {
      throw new AppError('CONFLICT', undefined, 'Profile already exists', {
        reason: 'profile_exists',
      });
    }
    throw err;
  }
}
