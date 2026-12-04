// Mastery model (specs/backend.md §8, BE-ENG-01..05). Pure: callers load and persist rows.
// Thresholds come from app_settings.mastery (see `masteryConfigFromSettings`).
import { Rating, createEmptyCard, fsrs } from 'ts-fsrs';
import type { Card, Grade } from 'ts-fsrs';

import type {
  AchievementKind,
  AssessmentMode,
  Difficulty,
  MasteryEventSource,
  MasteryStatus,
} from './enums.ts';
import { daysBetweenLocalDates, localDateOf } from './local-time.ts';

export type EvidenceSource = 'session_check' | 'practice' | 'mock_exam';

export interface MasteryConfig {
  /** app_settings.mastery.masteredThreshold (percent). */
  masteredThreshold: number;
  /** app_settings.mastery.requiredAssessments */
  requiredAssessments: number;
  /** app_settings.mastery.minDaysBetween (calendar days in the family timezone). */
  minDaysBetween: number;
  /** app_settings.mastery.demoteBelow (percent). */
  demoteBelow: number;
  /** BE-ENG-02: score below which the objective needs reinforcement... */
  reinforcementBelowScore: number;
  /** ...once it has at least this many evidences. */
  reinforcementMinEvidence: number;
  /** BE-ENG-01 K factor. */
  k: number;
  /** BE-ENG-01 D[d]: score anchor per question difficulty. */
  difficultyAnchors: Readonly<Record<Difficulty, number>>;
  /** BE-ENG-01 logistic scale. */
  logisticScale: number;
  /** BE-ENG-01 w per evidence source. */
  sourceWeights: Readonly<Record<EvidenceSource, number>>;
}

export const DEFAULT_MASTERY_CONFIG: MasteryConfig = {
  masteredThreshold: 80,
  requiredAssessments: 2,
  minDaysBetween: 2,
  demoteBelow: 60,
  reinforcementBelowScore: 40,
  reinforcementMinEvidence: 3,
  k: 20,
  difficultyAnchors: { 1: 35, 2: 60, 3: 85 },
  logisticScale: 15,
  sourceWeights: { session_check: 0.5, practice: 1.0, mock_exam: 1.2 },
};

/** Value stored in app_settings under key 'mastery' (all keys optional). */
export interface MasterySettingsValue {
  masteredThreshold?: number;
  requiredAssessments?: number;
  minDaysBetween?: number;
  demoteBelow?: number;
}

/** Merge app_settings.mastery (already validated by the caller) over the spec defaults. */
export const masteryConfigFromSettings = (value: MasterySettingsValue): MasteryConfig => {
  const d = DEFAULT_MASTERY_CONFIG;
  return {
    ...d,
    masteredThreshold: value.masteredThreshold ?? d.masteredThreshold,
    requiredAssessments: value.requiredAssessments ?? d.requiredAssessments,
    minDaysBetween: value.minDaysBetween ?? d.minDaysBetween,
    demoteBelow: value.demoteBelow ?? d.demoteBelow,
  };
};

/** ts-fsrs Card serialized for mastery.fsrs_card (jsonb). Dates are ISO-8601 UTC. */
export interface FsrsCardJson {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review: string | null;
}

/** Engine view of a `mastery` row. Instants are ISO-8601 UTC strings. */
export interface MasteryRecord {
  studentId: string;
  objectiveId: string;
  score: number;
  status: MasteryStatus;
  seenInSession: boolean;
  assessed: boolean;
  evidenceCount: number;
  lastPracticedAt: string | null;
  masteredAt: string | null;
  fsrsCard: FsrsCardJson | null;
  nextReviewAt: string | null;
}

export const emptyMastery = (studentId: string, objectiveId: string): MasteryRecord => ({
  studentId,
  objectiveId,
  score: 0,
  status: 'not_seen',
  seenInSession: false,
  assessed: false,
  evidenceCount: 0,
  lastPracticedAt: null,
  masteredAt: null,
  fsrsCard: null,
  nextReviewAt: null,
});

/** One graded answer on an objective (BE-GRD-04). */
export interface Evidence {
  source: EvidenceSource;
  /** answers.id / tutoring_sessions.id, stored in mastery_events.source_id. */
  sourceId: string | null;
  /** 0..1 */
  result: number;
  difficulty: Difficulty;
  /** ISO-8601 UTC. */
  at: string;
}

/** Objective-level result of a submitted assessment (fraction of the objective's items). */
export interface AssessmentResult {
  assessmentId: string;
  mode: AssessmentMode;
  /** 0..1 */
  result: number;
  /** ISO-8601 UTC (assessments.submitted_at). */
  at: string;
}

/** Row to insert into mastery_events (BE-ENG-04), minus family_id. */
export interface MasteryEventRecord {
  studentId: string;
  objectiveId: string;
  source: MasteryEventSource;
  sourceId: string | null;
  scoreBefore: number;
  scoreAfter: number;
  statusAfter: MasteryStatus;
  createdAt: string;
}

/** Achievement to insert (BE-ENG-05). The caller deduplicates against existing rows. */
export interface AchievementCandidate {
  kind: AchievementKind;
  objectiveId: string | null;
  topicId: string | null;
  earnedAt: string;
}

export interface MasteryUpdate {
  record: MasteryRecord;
  /** Null when neither score nor status changed. */
  event: MasteryEventRecord | null;
  achievements: AchievementCandidate[];
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** BE-ENG-01: expected result for a student with `score` on a question of difficulty `d`. */
export const expectedResult = (
  score: number,
  difficulty: Difficulty,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): number =>
  1 / (1 + Math.exp(-(score - config.difficultyAnchors[difficulty]) / config.logisticScale));

/** BE-ENG-01: Elo-style score update, clamped to 0..100 and rounded to numeric(5,2). */
export const updatedScore = (
  score: number,
  evidence: Pick<Evidence, 'source' | 'result' | 'difficulty'>,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): number => {
  const result = clamp(evidence.result, 0, 1);
  const w = config.sourceWeights[evidence.source];
  const next = score + config.k * w * (result - expectedResult(score, evidence.difficulty, config));
  return round2(clamp(next, 0, 100));
};

/** BE-ENG-03: < 0.5 Again, < 0.7 Hard, < 0.9 Good, else Easy. */
export const ratingForResult = (result: number): Grade => {
  if (result < 0.5) return Rating.Again;
  if (result < 0.7) return Rating.Hard;
  if (result < 0.9) return Rating.Good;
  return Rating.Easy;
};

// Fuzz disabled so scheduling is deterministic (pure engine).
const scheduler = fsrs({ enable_fuzz: false });

const cardToJson = (card: Card): FsrsCardJson => ({
  due: card.due.toISOString(),
  stability: card.stability,
  difficulty: card.difficulty,
  elapsed_days: card.elapsed_days,
  scheduled_days: card.scheduled_days,
  learning_steps: card.learning_steps,
  reps: card.reps,
  lapses: card.lapses,
  state: card.state,
  last_review: card.last_review ? card.last_review.toISOString() : null,
});

/** BE-ENG-03: review the objective's FSRS card with the rating derived from `result`. */
export const reviewFsrsCard = (
  card: FsrsCardJson | null,
  result: number,
  at: string,
): { card: FsrsCardJson; nextReviewAt: string } => {
  const now = new Date(at);
  const input = card ?? cardToJson(createEmptyCard(now));
  const { card: next } = scheduler.next(input, now, ratingForResult(result));
  const json = cardToJson(next);
  return { card: json, nextReviewAt: json.due };
};

const changed = (
  before: MasteryRecord,
  after: MasteryRecord,
  source: MasteryEventSource,
  sourceId: string | null,
  at: string,
): MasteryEventRecord | null =>
  before.score === after.score && before.status === after.status
    ? null
    : {
        studentId: after.studentId,
        objectiveId: after.objectiveId,
        source,
        sourceId,
        scoreBefore: before.score,
        scoreAfter: after.score,
        statusAfter: after.status,
        createdAt: at,
      };

/**
 * BE-ENG-01..04: apply one graded answer. Status rules for evidence:
 * not_seen -> in_progress; needs_reinforcement when score < 40 after >= 3 evidences.
 * `needs_reinforcement` and `mastered` are left as they are here: leaving them requires an
 * assessment (`applyAssessmentResult`).
 */
export const applyEvidence = (
  record: MasteryRecord,
  evidence: Evidence,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): MasteryUpdate => {
  const score = updatedScore(record.score, evidence, config);
  const evidenceCount = record.evidenceCount + 1;
  let status: MasteryStatus = record.status === 'not_seen' ? 'in_progress' : record.status;
  if (
    status === 'in_progress' &&
    evidenceCount >= config.reinforcementMinEvidence &&
    score < config.reinforcementBelowScore
  ) {
    status = 'needs_reinforcement';
  }
  const review = reviewFsrsCard(record.fsrsCard, evidence.result, evidence.at);
  const next: MasteryRecord = {
    ...record,
    score,
    status,
    evidenceCount,
    seenInSession: record.seenInSession || evidence.source === 'session_check',
    lastPracticedAt: evidence.at,
    fsrsCard: review.card,
    nextReviewAt: review.nextReviewAt,
  };
  return {
    record: next,
    event: changed(record, next, evidence.source, evidence.sourceId, evidence.at),
    achievements: [],
  };
};

/** BE-ENG-12: the session gave up on a pillar. */
export const markNeedsReinforcement = (
  record: MasteryRecord,
  at: string,
  sessionId: string | null,
): MasteryUpdate => {
  const next: MasteryRecord = {
    ...record,
    status: 'needs_reinforcement',
    seenInSession: true,
    masteredAt: null,
  };
  return {
    record: next,
    event: changed(record, next, 'session_check', sessionId, at),
    achievements: [],
  };
};

/** BE-ENG-02 helper: does the result history satisfy the "mastered" definition? */
export const qualifiesAsMastered = (
  results: readonly AssessmentResult[],
  timeZone: string,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): boolean => {
  const sorted = [...results].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  // Only results after the latest failing one (< demoteBelow) count: a demotion resets the clock.
  const lastFail = sorted.findLastIndex((r) => r.result * 100 < config.demoteBelow);
  const passing = sorted
    .slice(lastFail + 1)
    .filter((r) => r.result * 100 >= config.masteredThreshold);
  if (passing.length < config.requiredAssessments) return false;
  const first = passing[0];
  const lastPass = passing.at(-1);
  /* v8 ignore next -- guarded by the length check above */
  if (!first || !lastPass) return false;
  return (
    daysBetweenLocalDates(localDateOf(first.at, timeZone), localDateOf(lastPass.at, timeZone)) >=
    config.minDaysBetween
  );
};

/**
 * BE-ENG-02, BE-ENG-05: apply an objective's result from a submitted assessment.
 * `history` = earlier assessment results for the same student and objective.
 */
export const applyAssessmentResult = (
  record: MasteryRecord,
  outcome: AssessmentResult,
  history: readonly AssessmentResult[],
  timeZone: string,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): MasteryUpdate => {
  let status: MasteryStatus = record.status === 'not_seen' ? 'in_progress' : record.status;
  let masteredAt = record.masteredAt;
  const achievements: AchievementCandidate[] = [];
  if (status === 'mastered') {
    if (outcome.result * 100 < config.demoteBelow) {
      status = 'in_progress';
      masteredAt = null;
    }
  } else if (qualifiesAsMastered([...history, outcome], timeZone, config)) {
    status = 'mastered';
    masteredAt = outcome.at;
    achievements.push({
      kind: 'objective_mastered',
      objectiveId: record.objectiveId,
      topicId: null,
      earnedAt: outcome.at,
    });
    if (record.status === 'needs_reinforcement') {
      achievements.push({
        kind: 'hard_topic_overcome',
        objectiveId: record.objectiveId,
        topicId: null,
        earnedAt: outcome.at,
      });
    }
  }
  const next: MasteryRecord = { ...record, status, masteredAt, assessed: true };
  return {
    record: next,
    event: changed(record, next, outcome.mode, outcome.assessmentId, outcome.at),
    achievements,
  };
};

/** BE-ENG-05: topic mastered = every objective of the topic mastered, and it was not before. */
export const detectTopicMastered = (input: {
  topicId: string;
  statusesBefore: readonly MasteryStatus[];
  statusesAfter: readonly MasteryStatus[];
  at: string;
}): AchievementCandidate | null => {
  const all = (xs: readonly MasteryStatus[]): boolean =>
    xs.length > 0 && xs.every((s) => s === 'mastered');
  return all(input.statusesAfter) && !all(input.statusesBefore)
    ? { kind: 'topic_mastered', objectiveId: null, topicId: input.topicId, earnedAt: input.at }
    : null;
};

/** BE-ENG-05: weekly goal met when this week's minutes cross students.weekly_goal_minutes. */
export const detectWeeklyGoal = (input: {
  goalMinutes: number | null;
  minutesBefore: number;
  minutesAfter: number;
  at: string;
}): AchievementCandidate | null =>
  input.goalMinutes !== null &&
  input.goalMinutes > 0 &&
  input.minutesBefore < input.goalMinutes &&
  input.minutesAfter >= input.goalMinutes
    ? { kind: 'weekly_goal', objectiveId: null, topicId: null, earnedAt: input.at }
    : null;

/** mastery_events row (snake_case) for Kysely inserts, minus family_id. */
export const toMasteryEventRow = (e: MasteryEventRecord) => ({
  student_id: e.studentId,
  objective_id: e.objectiveId,
  source: e.source,
  source_id: e.sourceId,
  score_before: e.scoreBefore,
  score_after: e.scoreAfter,
  status_after: e.statusAfter,
  created_at: e.createdAt,
});

/** Columns of `mastery` to upsert from a record (snake_case), minus family_id. */
export const toMasteryRow = (r: MasteryRecord) => ({
  student_id: r.studentId,
  objective_id: r.objectiveId,
  score: r.score,
  status: r.status,
  seen_in_session: r.seenInSession,
  assessed: r.assessed,
  evidence_count: r.evidenceCount,
  last_practiced_at: r.lastPracticedAt,
  mastered_at: r.masteredAt,
  fsrs_card: r.fsrsCard,
  next_review_at: r.nextReviewAt,
});
