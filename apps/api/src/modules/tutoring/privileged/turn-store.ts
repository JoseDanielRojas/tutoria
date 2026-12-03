// Tutor turn persistence (specs/backend.md §6.5 step 6, BE-TUT-02, BE-TUT-03). Service role,
// actor `tutor`: writes the server-only columns (session_messages.llm_content, turn_events,
// question_keys) and the rows students may not write (questions, mastery, mastery_events,
// notifications, safety_alerts, study_tasks). Every statement is filtered by family_id and the
// session/student ids the caller already loaded under RLS.
import type { ClaudeMessageParam } from '@tutoria/ai';
import type { QuestionType, TutorEvent, UiComponent } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import {
  addLocalDays,
  applyEvidence,
  emptyMastery,
  localDateOf,
  markNeedsReinforcement,
  toMasteryEventRow,
  toMasteryRow,
  toSessionPillarRow,
  weekdayOfLocalDate,
  type EngineEffect,
  type FsrsCardJson,
  type MasteryConfig,
  type MasteryRecord,
  type SessionEngineState,
} from '@tutoria/engine';
import { sql, type Transaction } from 'kysely';
import type { DB } from '@tutoria/db';
import { z } from 'zod';

type Tx = Transaction<DB>;

const scopeFor = (familyId: string, reason: string) =>
  ({ actor: 'tutor', familyId, reason }) as const;

// ---- reads ----------------------------------------------------------------------------------

const StoredMessages = z.array(
  z.object({ role: z.enum(['user', 'assistant', 'system']), content: z.unknown() }),
);

/** The model conversation of the session (`llm_content` of every message, in order). */
export async function loadModelHistory(
  db: Db,
  familyId: string,
  sessionId: string,
): Promise<ClaudeMessageParam[]> {
  const rows = await withServiceRole(db, scopeFor(familyId, 'tutor.history'), (tx, s) =>
    tx
      .selectFrom('session_messages')
      .select('llm_content')
      .where('family_id', '=', s.familyId ?? '')
      .where('session_id', '=', sessionId)
      .where('llm_content', 'is not', null)
      .orderBy('seq')
      .execute(),
  );
  // Our own writes: validated for shape, then handed back to the AI layer verbatim.
  return rows.flatMap((r) => StoredMessages.parse(r.llm_content) as ClaudeMessageParam[]);
}

/**
 * BE-SAF-02 interim: whether the session already has an alert in an admin-only category. Guardians
 * cannot see those rows under RLS, and the student context cannot read alerts at all, so this
 * runs as the `tutor` actor.
 */
export async function sessionHasAdminOnlyAlert(
  db: Db,
  familyId: string,
  sessionId: string,
  categories: readonly string[],
): Promise<boolean> {
  if (categories.length === 0) return false;
  const row = await withServiceRole(db, scopeFor(familyId, 'tutor.safety_state'), (tx, s) =>
    tx
      .selectFrom('safety_alerts')
      .select('id')
      .where('family_id', '=', s.familyId ?? '')
      .where('session_id', '=', sessionId)
      .where('category', 'in', categories)
      .limit(1)
      .executeTakeFirst(),
  );
  return row !== undefined;
}

const StoredTurn = z.object({ turnId: z.string(), events: z.array(z.unknown()) });

/** Stored events of the tutor reply to a student turn, or null while it has none (BE-TUT-02). */
export async function findTurnReply(
  db: Db,
  familyId: string,
  sessionId: string,
  turnId: string,
): Promise<unknown[] | null> {
  const row = await withServiceRole(db, scopeFor(familyId, 'tutor.replay'), (tx, s) =>
    tx
      .selectFrom('session_messages')
      .select('turn_events')
      .where('family_id', '=', s.familyId ?? '')
      .where('session_id', '=', sessionId)
      .where('turn_events', 'is not', null)
      .where(sql<boolean>`turn_events->>'turnId' = ${turnId}`)
      .executeTakeFirst(),
  );
  if (!row) return null;
  return StoredTurn.parse(row.turn_events).events;
}

// ---- commit ---------------------------------------------------------------------------------

export interface NewQuestion {
  id: string;
  objectiveId: string;
  type: QuestionType;
  difficulty: 1 | 2 | 3;
  /** Client-safe body (DB-12). */
  body: Record<string, unknown>;
  answerKey: Record<string, unknown>;
  rubric: string | null;
}

export interface TutorMessageDraft {
  content: string;
  uiComponents: UiComponent[];
  llmContent: ClaudeMessageParam[] | null;
  /** Set on the last tutor message of the turn (replay, BE-TUT-02). */
  turnEvents: { turnId: string; events: TutorEvent[] } | null;
}

export interface NotificationDraft {
  type: 'pillar_to_reinforce' | 'safety' | 'tutor_note';
  title: string;
  body: string;
  data: Record<string, string>;
  /** Per-recipient suffix is appended (`:<profileId>`). */
  dedupeKey: string;
}

export interface SafetyAlertDraft {
  category: string;
  severity: 'low' | 'medium' | 'high';
  excerpt: string;
  /** The guardian was notified immediately (BE-SAF-02). */
  notified: boolean;
}

export interface TurnCommit {
  familyId: string;
  studentId: string;
  sessionId: string;
  topicId: string;
  timezone: string;
  at: Date;
  studentMessage: { id: string; llmContent: ClaudeMessageParam[] };
  tutorMessages: TutorMessageDraft[];
  questions: NewQuestion[];
  state: SessionEngineState;
  effects: readonly EngineEffect[];
  /** Answer graded in this turn (mastery_events.source_id). */
  answerId: string | null;
  masteryConfig: MasteryConfig;
  notifications: NotificationDraft[];
  safetyAlerts: SafetyAlertDraft[];
}

/** BE-PLN-04: review tasks are 10 minutes. */
const REVIEW_MINUTES = 10;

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

async function loadMastery(
  tx: Tx,
  familyId: string,
  studentId: string,
  objectiveId: string,
): Promise<MasteryRecord> {
  const r = await tx
    .selectFrom('mastery')
    .selectAll()
    .where('family_id', '=', familyId)
    .where('student_id', '=', studentId)
    .where('objective_id', '=', objectiveId)
    .executeTakeFirst();
  if (!r) return emptyMastery(studentId, objectiveId);
  const card = FsrsCard.safeParse(r.fsrs_card);
  return {
    studentId,
    objectiveId,
    score: Number(r.score),
    status: r.status,
    seenInSession: r.seen_in_session,
    assessed: r.assessed,
    evidenceCount: r.evidence_count,
    lastPracticedAt: r.last_practiced_at?.toISOString() ?? null,
    masteredAt: r.mastered_at?.toISOString() ?? null,
    fsrsCard: card.success ? (card.data satisfies FsrsCardJson) : null,
    nextReviewAt: r.next_review_at?.toISOString() ?? null,
  };
}

async function saveMastery(
  tx: Tx,
  familyId: string,
  record: MasteryRecord,
  at: Date,
): Promise<void> {
  const row = toMasteryRow(record);
  const values = {
    ...row,
    family_id: familyId,
    fsrs_card: row.fsrs_card === null ? null : JSON.stringify(row.fsrs_card),
    updated_at: at,
  };
  await tx
    .insertInto('mastery')
    .values(values)
    .onConflict((oc) =>
      oc.columns(['student_id', 'objective_id']).doUpdateSet({
        score: values.score,
        status: values.status,
        seen_in_session: values.seen_in_session,
        assessed: values.assessed,
        evidence_count: values.evidence_count,
        last_practiced_at: values.last_practiced_at,
        mastered_at: values.mastered_at,
        fsrs_card: values.fsrs_card,
        next_review_at: values.next_review_at,
        updated_at: at,
      }),
    )
    .execute();
}

/** Monday (family timezone) of the week containing `localDate` (study_plans.week_start). */
const weekStartOf = (localDate: string): string =>
  addLocalDays(localDate, -((weekdayOfLocalDate(localDate) + 6) % 7));

/**
 * BE-ENG-12 review scheduling: the objective is due for review tomorrow (`mastery.next_review_at`
 * drives review tasks, BE-ENG-03), and when that week already has a plan a 10-minute `review`
 * task is added to it. Without a plan the planner picks the due review up when it generates.
 */
async function scheduleReview(
  tx: Tx,
  c: TurnCommit,
  record: MasteryRecord,
): Promise<MasteryRecord> {
  const due = new Date(c.at.getTime() + 24 * 60 * 60 * 1000);
  const plan = await tx
    .selectFrom('study_plans')
    .select('id')
    .where('family_id', '=', c.familyId)
    .where('student_id', '=', c.studentId)
    .where('week_start', '=', sql<Date>`${weekStartOf(localDateOf(due, c.timezone))}::date`)
    .where('status', '<>', 'superseded')
    .executeTakeFirst();
  if (plan) {
    await tx
      .insertInto('study_tasks')
      .values({
        family_id: c.familyId,
        plan_id: plan.id,
        student_id: c.studentId,
        kind: 'review',
        topic_id: c.topicId,
        objective_id: record.objectiveId,
        scheduled_for: due,
        duration_minutes: REVIEW_MINUTES,
      })
      .execute();
  }
  return { ...record, nextReviewAt: due.toISOString() };
}

/** Applies the engine effects that touch mastery (BE-ENG-04, BE-ENG-12, BE-ENG-14). */
async function applyMasteryEffects(tx: Tx, c: TurnCommit): Promise<void> {
  const at = c.at.toISOString();
  const records = new Map<string, MasteryRecord>();
  const get = async (objectiveId: string): Promise<MasteryRecord> =>
    records.get(objectiveId) ?? (await loadMastery(tx, c.familyId, c.studentId, objectiveId));
  const events: Array<ReturnType<typeof toMasteryEventRow>> = [];
  for (const effect of c.effects) {
    switch (effect.type) {
      case 'objective_seen': {
        const r = await get(effect.objectiveId);
        records.set(effect.objectiveId, { ...r, seenInSession: true });
        break;
      }
      case 'mastery_evidence': {
        const update = applyEvidence(
          await get(effect.objectiveId),
          {
            source: effect.source,
            sourceId: c.answerId ?? c.sessionId,
            result: effect.result,
            difficulty: effect.difficulty,
            at,
          },
          c.masteryConfig,
        );
        records.set(effect.objectiveId, update.record);
        if (update.event) events.push(toMasteryEventRow(update.event));
        break;
      }
      case 'mastery_needs_reinforcement': {
        const update = markNeedsReinforcement(await get(effect.objectiveId), at, c.sessionId);
        records.set(effect.objectiveId, update.record);
        if (update.event) events.push(toMasteryEventRow(update.event));
        break;
      }
      case 'schedule_review':
        records.set(effect.objectiveId, await scheduleReview(tx, c, await get(effect.objectiveId)));
        break;
      default:
        break;
    }
  }
  for (const record of records.values()) await saveMastery(tx, c.familyId, record, c.at);
  if (events.length > 0) {
    await tx
      .insertInto('mastery_events')
      .values(events.map((e) => ({ ...e, family_id: c.familyId })))
      .execute();
  }
}

/** Guardian notifications (BE-NOT-01/02): every guardian of the family unless they opted out. */
async function insertNotifications(tx: Tx, c: TurnCommit): Promise<void> {
  if (c.notifications.length === 0) return;
  const guardians = await tx
    .selectFrom('profiles')
    .select('id')
    .where('family_id', '=', c.familyId)
    .where('role', '=', 'guardian')
    .execute();
  for (const n of c.notifications) {
    for (const g of guardians) {
      const optedOut = await tx
        .selectFrom('notification_preferences')
        .select('id')
        .where('family_id', '=', c.familyId)
        .where('recipient_profile_id', '=', g.id)
        .where('type', '=', n.type)
        .where('channel', '=', 'push')
        .where('enabled', '=', false)
        .executeTakeFirst();
      if (optedOut) continue;
      await tx
        .insertInto('notifications')
        .values({
          family_id: c.familyId,
          recipient_profile_id: g.id,
          channel: 'push',
          type: n.type,
          title: n.title,
          body: n.body,
          data: JSON.stringify(n.data),
          dedupe_key: `${n.dedupeKey}:${g.id}`,
          scheduled_for: c.at,
        })
        .onConflict((oc) => oc.column('dedupe_key').doNothing())
        .execute();
    }
  }
}

/**
 * Persists a completed turn atomically (BE-TUT-03): student message model content, tutor
 * message(s) with components, raw model content and the replay record, new questions and their
 * keys, engine state, session_pillars, mastery effects, notifications and safety alerts.
 */
export async function commitTurn(db: Db, c: TurnCommit): Promise<void> {
  await withServiceRole(db, scopeFor(c.familyId, 'tutor.commit'), async (tx, s) => {
    const familyId = s.familyId ?? '';
    await tx
      .updateTable('session_messages')
      .set({ llm_content: JSON.stringify(c.studentMessage.llmContent) })
      .where('id', '=', c.studentMessage.id)
      .where('family_id', '=', familyId)
      .where('session_id', '=', c.sessionId)
      .execute();

    for (const q of c.questions) {
      await tx
        .insertInto('questions')
        .values({
          id: q.id,
          family_id: familyId,
          student_id: c.studentId,
          objective_id: q.objectiveId,
          origin: 'session',
          type: q.type,
          difficulty: q.difficulty,
          body: JSON.stringify(q.body),
        })
        .execute();
      await tx
        .insertInto('question_keys')
        .values({
          question_id: q.id,
          family_id: familyId,
          answer_key: JSON.stringify(q.answerKey),
          rubric: q.rubric === null ? null : JSON.stringify(q.rubric),
        })
        .execute();
    }

    let { seq } = await tx
      .selectFrom('session_messages')
      .select((eb) => eb.fn.coalesce(eb.fn.max('seq'), eb.lit(0)).as('seq'))
      .where('session_id', '=', c.sessionId)
      .where('family_id', '=', familyId)
      .executeTakeFirstOrThrow();
    for (const m of c.tutorMessages) {
      seq += 1;
      await tx
        .insertInto('session_messages')
        .values({
          family_id: familyId,
          session_id: c.sessionId,
          seq,
          role: 'tutor',
          content: m.content,
          ui_components: JSON.stringify(m.uiComponents),
          llm_content: m.llmContent === null ? null : JSON.stringify(m.llmContent),
          turn_events: m.turnEvents === null ? null : JSON.stringify(m.turnEvents),
          created_at: c.at,
        })
        .execute();
    }

    const completed = c.state.status === 'completed';
    await tx
      .updateTable('tutoring_sessions')
      .set({
        engine_state: JSON.stringify(c.state),
        status: completed ? 'completed' : 'active',
        last_activity_at: c.at,
        ...(completed ? { ended_at: c.at } : {}),
      })
      .where('id', '=', c.sessionId)
      .where('family_id', '=', familyId)
      .execute();

    for (const p of c.state.pillars) {
      const row = toSessionPillarRow(p);
      await tx
        .insertInto('session_pillars')
        .values({ ...row, session_id: c.sessionId, family_id: familyId })
        .onConflict((oc) =>
          oc.columns(['session_id', 'objective_id']).doUpdateSet({
            status: row.status,
            current_step: row.current_step,
            approaches_tried: row.approaches_tried,
            hint_level: row.hint_level,
            understood_at: row.understood_at,
          }),
        )
        .execute();
    }

    await applyMasteryEffects(tx, { ...c, familyId });
    await insertNotifications(tx, { ...c, familyId });

    for (const a of c.safetyAlerts) {
      await tx
        .insertInto('safety_alerts')
        .values({
          family_id: familyId,
          student_id: c.studentId,
          session_id: c.sessionId,
          message_id: c.studentMessage.id,
          category: a.category,
          severity: a.severity,
          excerpt: a.excerpt,
          status: a.notified ? 'guardian_notified' : 'open',
          notified_at: a.notified ? c.at : null,
          created_at: c.at,
        })
        .execute();
    }
  });
}
