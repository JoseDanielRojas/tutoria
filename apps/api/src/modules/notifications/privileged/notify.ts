// Notification effects for other modules [BE-NOT-01] [BE-ENG-05] [BE-SAF-02]. They run with the
// service role (actor `notify`) because the triggering request is often a student's, and
// students cannot create notifications for their guardians under RLS. Always family-scoped.
// Typical callers: the tutor pipeline for the engine effect `notify_guardian`
// (pillar_to_reinforce), mastery for achievements, safety for alerts.
import type { SafetyCategory } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import {
  enqueueNotifications,
  guardianProfileIds,
  subjectNameOfObjective,
  type NotificationDraft,
} from '../effects.ts';
import { guardianVisible } from '../../safety/privileged/alerts.ts';

type Draft = Omit<NotificationDraft, 'recipient'>;

/** Creates one notification per guardian of the family. Returns the rows created. */
export function notifyGuardians(
  db: Db,
  input: { familyId: string; reason: string; build: (profileId: string) => Draft },
): Promise<number> {
  return withServiceRole(
    db,
    { actor: 'notify', familyId: input.familyId, reason: input.reason },
    async (tx) => {
      const guardians = await guardianProfileIds(tx, input.familyId);
      return enqueueNotifications(
        tx,
        input.familyId,
        guardians.map((profileId) => ({
          ...input.build(profileId),
          recipient: { kind: 'guardian', profileId },
        })),
      );
    },
  );
}

/** Engine effect `notify_guardian` / `pillar_to_reinforce` (BE-NOT-01). */
export async function notifyPillarToReinforce(
  db: Db,
  input: { familyId: string; studentId: string; objectiveId: string; now: Date },
): Promise<number> {
  const subject = await withServiceRole(
    db,
    { actor: 'notify', familyId: input.familyId, reason: 'notify.pillar_to_reinforce' },
    (tx) => subjectNameOfObjective(tx, input.familyId, input.objectiveId),
  );
  return notifyGuardians(db, {
    familyId: input.familyId,
    reason: 'notify.pillar_to_reinforce',
    build: (profileId) => ({
      type: 'pillar_to_reinforce',
      params: { subject },
      data: { screen: 'alerts', studentId: input.studentId, objectiveId: input.objectiveId },
      dedupeKey: `pillar_to_reinforce:${input.objectiveId}:${profileId}:${input.now.toISOString().slice(0, 10)}`,
      scheduledFor: input.now,
    }),
  });
}

/** BE-ENG-05: the guardian gets an achievement notification. */
export function notifyAchievement(
  db: Db,
  input: { familyId: string; studentId: string; achievementId: string; now: Date },
): Promise<number> {
  return notifyGuardians(db, {
    familyId: input.familyId,
    reason: 'notify.achievement',
    build: (profileId) => ({
      type: 'achievement',
      data: {
        screen: 'achievements',
        studentId: input.studentId,
        achievementId: input.achievementId,
      },
      dedupeKey: `achievement:${input.achievementId}:${profileId}`,
      scheduledFor: input.now,
    }),
  });
}

/**
 * BE-SAF-02: immediate guardian notification for a safety alert. `high` bypasses quiet hours
 * (the dispatcher reads `data.severity`). Interim rule: admin-only categories (`abuse`) never
 * notify a guardian; returns 0.
 */
export async function notifySafetyAlert(
  db: Db,
  input: {
    familyId: string;
    studentId: string;
    alertId: string;
    category: SafetyCategory;
    severity: 'low' | 'medium' | 'high';
    now: Date;
  },
): Promise<number> {
  if (!guardianVisible(input.category)) return 0;
  return notifyGuardians(db, {
    familyId: input.familyId,
    reason: 'notify.safety',
    build: (profileId) => ({
      type: 'safety',
      data: {
        screen: 'safety',
        studentId: input.studentId,
        alertId: input.alertId,
        severity: input.severity,
      },
      dedupeKey: `safety:${input.alertId}:${profileId}`,
      scheduledFor: input.now,
    }),
  });
}
