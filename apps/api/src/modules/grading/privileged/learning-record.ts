// Student model writes after grading (specs/backend.md §8): mastery, mastery_events,
// misconceptions, achievements and the guardian's achievement notification. Students can only
// read these tables (RLS Pattern B read-only) and the graders write them, so these helpers run
// inside a service-role transaction opened by the caller (actor `grader`); every statement is
// filtered by `family_id` + `student_id` (DB-04). Pure decisions come from packages/engine.
import type { DB } from '@tutoria/db';
import {
  applyAssessmentResult,
  applyEvidence,
  DEFAULT_MASTERY_CONFIG,
  detectTopicMastered,
  emptyMastery,
  masteryConfigFromSettings,
  toMasteryEventRow,
  toMasteryRow,
  type AchievementCandidate,
  type AssessmentResult,
  type Evidence,
  type FsrsCardJson,
  type MasteryConfig,
  type MasteryRecord,
  type MasteryStatus,
  type MasteryUpdate,
} from '@tutoria/engine';
import { achievementNotificationText } from '@tutoria/i18n';
import type { Transaction } from 'kysely';
import { z } from 'zod';

export type ServiceTx = Transaction<DB>;

export interface StudentRef {
  familyId: string;
  studentId: string;
}

const MasterySettings = z
  .object({
    masteredThreshold: z.number().optional(),
    requiredAssessments: z.number().int().optional(),
    minDaysBetween: z.number().int().optional(),
    demoteBelow: z.number().optional(),
  })
  .loose();

/** Thresholds from `app_settings.mastery` over the spec defaults (BE-ENG-02). */
export async function loadMasteryConfig(tx: ServiceTx): Promise<MasteryConfig> {
  const row = await tx
    .selectFrom('app_settings')
    .select('value')
    .where('key', '=', 'mastery')
    .executeTakeFirst();
  const parsed = MasterySettings.safeParse(row?.value);
  return parsed.success ? masteryConfigFromSettings(parsed.data) : DEFAULT_MASTERY_CONFIG;
}

const FsrsCard = z.object({
  due: z.string(),
  stability: z.number(),
  difficulty: z.number(),
  elapsed_days: z.number(),
  scheduled_days: z.number(),
  learning_steps: z.number(),
  reps: z.number(),
  lapses: z.number(),
  state: z.number(),
  last_review: z.string().nullable(),
});

const iso = (d: Date | null): string | null => (d === null ? null : d.toISOString());

export async function loadMasteryRecords(
  tx: ServiceTx,
  ref: StudentRef,
  objectiveIds: readonly string[],
): Promise<Map<string, MasteryRecord>> {
  const out = new Map<string, MasteryRecord>();
  if (objectiveIds.length === 0) return out;
  const rows = await tx
    .selectFrom('mastery')
    .selectAll()
    .where('family_id', '=', ref.familyId)
    .where('student_id', '=', ref.studentId)
    .where('objective_id', 'in', objectiveIds)
    .execute();
  for (const r of rows) {
    const card = FsrsCard.safeParse(r.fsrs_card);
    out.set(r.objective_id, {
      studentId: r.student_id,
      objectiveId: r.objective_id,
      score: Number(r.score),
      status: r.status,
      seenInSession: r.seen_in_session,
      assessed: r.assessed,
      evidenceCount: r.evidence_count,
      lastPracticedAt: iso(r.last_practiced_at),
      masteredAt: iso(r.mastered_at),
      fsrsCard: card.success ? (card.data satisfies FsrsCardJson) : null,
      nextReviewAt: iso(r.next_review_at),
    });
  }
  return out;
}

/** Upserts the mastery row and writes its `mastery_events` row when something changed (BE-ENG-04). */
export async function saveMasteryUpdate(
  tx: ServiceTx,
  ref: StudentRef,
  update: MasteryUpdate,
  at: Date,
): Promise<void> {
  const row = {
    ...toMasteryRow(update.record),
    fsrs_card: update.record.fsrsCard === null ? null : JSON.stringify(update.record.fsrsCard),
    family_id: ref.familyId,
    updated_at: at,
  };
  const { student_id: _s, objective_id: _o, family_id: _f, ...changes } = row;
  await tx
    .insertInto('mastery')
    .values(row)
    .onConflict((oc) => oc.columns(['student_id', 'objective_id']).doUpdateSet(changes))
    .execute();
  if (update.event) {
    await tx
      .insertInto('mastery_events')
      .values({ ...toMasteryEventRow(update.event), family_id: ref.familyId })
      .execute();
  }
}

/** BE-GRD-04: one graded answer → mastery evidence. Returns the updated record. */
export async function recordEvidence(
  tx: ServiceTx,
  ref: StudentRef,
  objectiveId: string,
  evidence: Evidence,
  config: MasteryConfig,
  at: Date,
): Promise<MasteryRecord> {
  const current =
    (await loadMasteryRecords(tx, ref, [objectiveId])).get(objectiveId) ??
    emptyMastery(ref.studentId, objectiveId);
  const update = applyEvidence(current, evidence, config);
  await saveMasteryUpdate(tx, ref, update, at);
  return update.record;
}

/** BE-GRD-04: upsert misconceptions by tag (occurrences + 1, re-opened if resolved). */
export async function upsertMisconceptions(
  tx: ServiceTx,
  ref: StudentRef,
  input: { subjectId: string; objectiveId: string; tags: readonly string[]; at: Date },
): Promise<void> {
  const tags = [
    ...new Set(
      input.tags
        .map((t) =>
          t
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '_'),
        )
        .filter((t) => t.length > 0 && t.length <= 80),
    ),
  ];
  for (const tag of tags) {
    await tx
      .insertInto('misconceptions')
      .values({
        family_id: ref.familyId,
        student_id: ref.studentId,
        subject_id: input.subjectId,
        objective_id: input.objectiveId,
        tag,
        // The model returns slugs only; the readable description is the slug itself.
        description: tag.replace(/[_-]+/g, ' '),
        last_seen_at: input.at,
      })
      .onConflict((oc) =>
        oc.columns(['student_id', 'tag']).doUpdateSet((eb) => ({
          occurrences: eb('misconceptions.occurrences', '+', 1),
          last_seen_at: input.at,
          objective_id: input.objectiveId,
          resolved_at: null,
        })),
      )
      .execute();
  }
}

export interface AssessmentObjectiveOutcome {
  objectiveId: string;
  topicId: string;
  outcome: AssessmentResult;
  /** Earlier assessment results of this student on the objective. */
  history: AssessmentResult[];
}

/**
 * BE-ENG-02, BE-ENG-05: apply each objective's assessment result (mastered after ≥ 2 results
 * ≥ 80% on dates ≥ 2 days apart, demotion below 60%), then detect topic mastery.
 * Returns the new mastery per objective and the achievement candidates.
 */
export async function recordAssessmentOutcomes(
  tx: ServiceTx,
  ref: StudentRef,
  outcomes: readonly AssessmentObjectiveOutcome[],
  timeZone: string,
  config: MasteryConfig,
  at: Date,
): Promise<{ records: Map<string, MasteryRecord>; achievements: AchievementCandidate[] }> {
  const topicIds = [...new Set(outcomes.map((o) => o.topicId))];
  const topicObjectives =
    topicIds.length === 0
      ? []
      : await tx
          .selectFrom('learning_objectives')
          .select(['id', 'topic_id'])
          .where('family_id', '=', ref.familyId)
          .where('topic_id', 'in', topicIds)
          .execute();
  const before = await loadMasteryRecords(
    tx,
    ref,
    topicObjectives.map((o) => o.id),
  );
  const statusBefore = (id: string): MasteryStatus => before.get(id)?.status ?? 'not_seen';
  const after = new Map(before);
  const achievements: AchievementCandidate[] = [];
  for (const o of outcomes) {
    const current = after.get(o.objectiveId) ?? emptyMastery(ref.studentId, o.objectiveId);
    const update = applyAssessmentResult(current, o.outcome, o.history, timeZone, config);
    await saveMasteryUpdate(tx, ref, update, at);
    after.set(o.objectiveId, update.record);
    achievements.push(...update.achievements);
  }
  for (const topicId of topicIds) {
    const ids = topicObjectives.filter((t) => t.topic_id === topicId).map((t) => t.id);
    const topic = detectTopicMastered({
      topicId,
      statusesBefore: ids.map(statusBefore),
      statusesAfter: ids.map((id) => after.get(id)?.status ?? 'not_seen'),
      at: at.toISOString(),
    });
    if (topic) achievements.push(topic);
  }
  return { records: after, achievements };
}

/**
 * BE-ENG-05: stores new achievements (an objective or topic earns each kind once) and queues an
 * `achievement` push for every guardian who did not turn it off. Returns the stored kinds.
 */
export async function storeAchievements(
  tx: ServiceTx,
  ref: StudentRef,
  candidates: readonly AchievementCandidate[],
): Promise<AchievementCandidate[]> {
  const stored: AchievementCandidate[] = [];
  for (const a of candidates) {
    let dup = tx
      .selectFrom('achievements')
      .select('id')
      .where('family_id', '=', ref.familyId)
      .where('student_id', '=', ref.studentId)
      .where('kind', '=', a.kind);
    dup =
      a.objectiveId === null
        ? dup.where('objective_id', 'is', null)
        : dup.where('objective_id', '=', a.objectiveId);
    dup =
      a.topicId === null
        ? dup.where('topic_id', 'is', null)
        : dup.where('topic_id', '=', a.topicId);
    // weekly_goal is per week: dedupe on the week of earned_at.
    if (a.kind === 'weekly_goal') {
      dup = dup.where('earned_at', '>=', new Date(Date.parse(a.earnedAt) - 7 * 86_400_000));
    }
    if (await dup.executeTakeFirst()) continue;
    const { id } = await tx
      .insertInto('achievements')
      .values({
        family_id: ref.familyId,
        student_id: ref.studentId,
        kind: a.kind,
        objective_id: a.objectiveId,
        topic_id: a.topicId,
        earned_at: a.earnedAt,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await notifyGuardians(tx, ref, id, a);
    stored.push(a);
  }
  return stored;
}

async function notifyGuardians(
  tx: ServiceTx,
  ref: StudentRef,
  achievementId: string,
  a: AchievementCandidate,
): Promise<void> {
  const guardians = await tx
    .selectFrom('profiles')
    .select(['profiles.id'])
    .where('profiles.family_id', '=', ref.familyId)
    .where('profiles.role', '=', 'guardian')
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('notification_preferences as np')
            .select('np.id')
            .whereRef('np.recipient_profile_id', '=', 'profiles.id')
            .where('np.type', '=', 'achievement')
            .where('np.channel', '=', 'push')
            .where('np.enabled', '=', false),
        ),
      ),
    )
    .execute();
  if (guardians.length === 0) return;
  const text = achievementNotificationText(a.kind);
  await tx
    .insertInto('notifications')
    .values(
      guardians.map((g) => ({
        family_id: ref.familyId,
        recipient_profile_id: g.id,
        channel: 'push' as const,
        type: 'achievement',
        title: text.title,
        body: text.body,
        data: JSON.stringify({
          kind: a.kind,
          studentId: ref.studentId,
          objectiveId: a.objectiveId,
          topicId: a.topicId,
        }),
        dedupe_key: `achievement:${achievementId}:${g.id}`,
        scheduled_for: a.earnedAt,
      })),
    )
    .onConflict((oc) => oc.column('dedupe_key').doNothing())
    .execute();
}
