import { Rating } from 'ts-fsrs';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MASTERY_CONFIG,
  applyAssessmentResult,
  applyEvidence,
  detectTopicMastered,
  detectWeeklyGoal,
  emptyMastery,
  expectedResult,
  markNeedsReinforcement,
  masteryConfigFromSettings,
  qualifiesAsMastered,
  ratingForResult,
  reviewFsrsCard,
  toMasteryEventRow,
  toMasteryRow,
  updatedScore,
} from './mastery.ts';
import type { AssessmentResult, Evidence, MasteryRecord } from './mastery.ts';

const TZ = 'America/Costa_Rica'; // UTC-6, no DST
const base = (): MasteryRecord => emptyMastery('s1', 'o1');
const ev = (over: Partial<Evidence> = {}): Evidence => ({
  source: 'practice',
  sourceId: 'a1',
  result: 1,
  difficulty: 2,
  at: '2026-12-01T15:00:00.000Z',
  ...over,
});
const res = (result: number, at: string, id = 'as1'): AssessmentResult => ({
  assessmentId: id,
  mode: 'practice',
  result,
  at,
});

describe('BE-ENG-01 score update', () => {
  it('BE-ENG-01 expected = 1 / (1 + e^(-(score - D[d]) / 15)) with D = {1: 35, 2: 60, 3: 85}', () => {
    expect(expectedResult(60, 2)).toBeCloseTo(0.5, 10);
    expect(expectedResult(35, 1)).toBeCloseTo(0.5, 10);
    expect(expectedResult(85, 3)).toBeCloseTo(0.5, 10);
    expect(expectedResult(75, 2)).toBeCloseTo(1 / (1 + Math.exp(-1)), 10);
  });

  it('BE-ENG-01 score += K * w * (result - expected) with K = 20 and w per source', () => {
    // score 60, difficulty 2 -> expected 0.5
    expect(updatedScore(60, { source: 'practice', result: 1, difficulty: 2 })).toBe(70);
    expect(updatedScore(60, { source: 'session_check', result: 1, difficulty: 2 })).toBe(65);
    expect(updatedScore(60, { source: 'mock_exam', result: 1, difficulty: 2 })).toBe(72);
    expect(updatedScore(60, { source: 'practice', result: 0, difficulty: 2 })).toBe(50);
  });

  it('BE-ENG-01 clamps the score to 0..100 and the result to 0..1', () => {
    expect(
      updatedScore(100, { source: 'mock_exam', result: 1, difficulty: 3 }),
    ).toBeLessThanOrEqual(100);
    expect(updatedScore(99.9, { source: 'mock_exam', result: 5, difficulty: 3 })).toBe(100);
    expect(updatedScore(0, { source: 'mock_exam', result: -1, difficulty: 1 })).toBe(0);
  });

  it('BE-ENG-01 rounds to two decimals (numeric(5,2))', () => {
    const s = updatedScore(0, { source: 'practice', result: 1, difficulty: 1 });
    expect(Math.round(s * 100) / 100).toBe(s);
  });
});

describe('BE-ENG-02 status rules from evidence', () => {
  it('BE-ENG-02 first evidence moves not_seen to in_progress', () => {
    const u = applyEvidence(base(), ev());
    expect(u.record).toMatchObject({
      status: 'in_progress',
      evidenceCount: 1,
      lastPracticedAt: ev().at,
    });
  });

  it('BE-ENG-02 score < 40 after >= 3 evidences means needs_reinforcement', () => {
    let r = base();
    const statuses: string[] = [];
    for (let i = 0; i < 3; i++) {
      r = applyEvidence(r, ev({ result: 0, difficulty: 1 })).record;
      statuses.push(r.status);
    }
    expect(statuses).toEqual(['in_progress', 'in_progress', 'needs_reinforcement']);
  });

  it('BE-ENG-02 good evidence does not clear needs_reinforcement nor demote mastered', () => {
    const nr = { ...base(), status: 'needs_reinforcement' as const, evidenceCount: 5, score: 20 };
    expect(applyEvidence(nr, ev({ result: 1 })).record.status).toBe('needs_reinforcement');
    const m = { ...base(), status: 'mastered' as const, evidenceCount: 5, score: 20 };
    expect(applyEvidence(m, ev({ result: 0 })).record.status).toBe('mastered');
  });

  it('BE-ENG-02 session_check evidence marks the objective seen in session', () => {
    expect(applyEvidence(base(), ev({ source: 'session_check' })).record.seenInSession).toBe(true);
    expect(applyEvidence(base(), ev({ source: 'practice' })).record.seenInSession).toBe(false);
  });

  it('BE-ENG-02 BE-ENG-12 markNeedsReinforcement sets the status and clears masteredAt', () => {
    const m = {
      ...base(),
      status: 'mastered' as const,
      masteredAt: '2026-11-01T00:00:00.000Z',
      score: 70,
    };
    const u = markNeedsReinforcement(m, '2026-12-01T15:00:00.000Z', 'sess1');
    expect(u.record).toMatchObject({
      status: 'needs_reinforcement',
      masteredAt: null,
      seenInSession: true,
    });
    expect(u.event).toMatchObject({
      source: 'session_check',
      sourceId: 'sess1',
      scoreBefore: 70,
      scoreAfter: 70,
    });
  });
});

describe('BE-ENG-02 mastered from assessments', () => {
  const d1 = '2026-12-01T15:00:00.000Z';
  const d2 = '2026-12-02T15:00:00.000Z';
  const d3 = '2026-12-03T15:00:00.000Z';

  it('BE-ENG-02 needs >= 2 results >= 80% on dates >= 2 days apart', () => {
    expect(qualifiesAsMastered([res(0.9, d1), res(0.85, d3)], TZ)).toBe(true);
    expect(qualifiesAsMastered([res(0.9, d1), res(0.85, d2)], TZ)).toBe(false);
    expect(qualifiesAsMastered([res(0.9, d1)], TZ)).toBe(false);
    expect(qualifiesAsMastered([res(0.9, d1), res(0.79, d3)], TZ)).toBe(false);
  });

  it('BE-ENG-02 compares calendar dates in the family timezone', () => {
    // 2026-12-01 23:30 local (05:30Z next day) and 2026-12-03 00:30 local: 2 local days apart
    const late = '2026-12-02T05:30:00.000Z';
    const early = '2026-12-03T06:30:00.000Z';
    expect(qualifiesAsMastered([res(0.9, late), res(0.9, early)], TZ)).toBe(true);
    // Same instants are only 1 UTC day apart
    expect(qualifiesAsMastered([res(0.9, late), res(0.9, early)], 'UTC')).toBe(false);
  });

  it('BE-ENG-02 a failing result resets the window', () => {
    expect(qualifiesAsMastered([res(0.9, d1), res(0.5, d2), res(0.9, d3)], TZ)).toBe(false);
  });

  it('BE-ENG-02 BE-ENG-05 reaching mastery sets mastered_at and emits objective_mastered', () => {
    const r = { ...base(), status: 'in_progress' as const, score: 85 };
    const u = applyAssessmentResult(r, res(0.9, d3, 'as2'), [res(0.85, d1)], TZ);
    expect(u.record).toMatchObject({ status: 'mastered', masteredAt: d3, assessed: true });
    expect(u.event).toMatchObject({ source: 'practice', sourceId: 'as2', statusAfter: 'mastered' });
    expect(u.achievements).toEqual([
      { kind: 'objective_mastered', objectiveId: 'o1', topicId: null, earnedAt: d3 },
    ]);
  });

  it('BE-ENG-05 hard topic overcome: needs_reinforcement -> mastered', () => {
    const r = { ...base(), status: 'needs_reinforcement' as const };
    const u = applyAssessmentResult(r, res(0.9, d3), [res(0.85, d1)], TZ);
    expect(u.achievements.map((a) => a.kind)).toEqual([
      'objective_mastered',
      'hard_topic_overcome',
    ]);
  });

  it('BE-ENG-02 not enough results keeps the status and only flags assessed (no event)', () => {
    const r = { ...base(), status: 'in_progress' as const };
    const u = applyAssessmentResult(r, res(0.9, d1), [], TZ);
    expect(u.record).toMatchObject({ status: 'in_progress', assessed: true });
    expect(u.event).toBeNull();
    expect(u.achievements).toEqual([]);
  });

  it('BE-ENG-02 an assessment on a not_seen objective moves it to in_progress', () => {
    const u = applyAssessmentResult(base(), { ...res(0.3, d1), mode: 'mock_exam' }, [], TZ);
    expect(u.record.status).toBe('in_progress');
    expect(u.event).toMatchObject({ source: 'mock_exam', statusAfter: 'in_progress' });
  });

  it('BE-ENG-02 mastered drops to in_progress if a later assessment is < 60%', () => {
    const m = { ...base(), status: 'mastered' as const, masteredAt: d1 };
    const u = applyAssessmentResult(m, res(0.59, d3), [], TZ);
    expect(u.record).toMatchObject({ status: 'in_progress', masteredAt: null });
    const keep = applyAssessmentResult(m, res(0.6, d3), [], TZ);
    expect(keep.record.status).toBe('mastered');
  });

  it('BE-ENG-02 thresholds come from app_settings.mastery', () => {
    const cfg = masteryConfigFromSettings({ masteredThreshold: 90, minDaysBetween: 1 });
    expect(cfg).toMatchObject({
      masteredThreshold: 90,
      minDaysBetween: 1,
      requiredAssessments: 2,
      demoteBelow: 60,
    });
    expect(qualifiesAsMastered([res(0.9, d1), res(0.9, d2)], TZ, cfg)).toBe(true);
    expect(qualifiesAsMastered([res(0.85, d1), res(0.9, d2)], TZ, cfg)).toBe(false);
    expect(masteryConfigFromSettings({})).toEqual(DEFAULT_MASTERY_CONFIG);
  });
});

describe('BE-ENG-03 FSRS', () => {
  it('BE-ENG-03 rating: < 0.5 Again, < 0.7 Hard, < 0.9 Good, else Easy', () => {
    expect([0, 0.49, 0.5, 0.69, 0.7, 0.89, 0.9, 1].map(ratingForResult)).toEqual([
      Rating.Again,
      Rating.Again,
      Rating.Hard,
      Rating.Hard,
      Rating.Good,
      Rating.Good,
      Rating.Easy,
      Rating.Easy,
    ]);
  });

  it('BE-ENG-03 evidence reviews the card and sets next_review_at from its due date', () => {
    const u = applyEvidence(base(), ev({ result: 1 }));
    expect(u.record.fsrsCard).not.toBeNull();
    expect(u.record.nextReviewAt).toBe(u.record.fsrsCard?.due);
    expect(Date.parse(u.record.nextReviewAt ?? '')).toBeGreaterThan(Date.parse(ev().at));
    expect(u.record.fsrsCard?.reps).toBe(1);
  });

  it('BE-ENG-03 is deterministic and a better result schedules later', () => {
    const at = '2026-12-01T15:00:00.000Z';
    const first = reviewFsrsCard(null, 0.8, at).card;
    const later = '2026-12-05T15:00:00.000Z';
    const again = reviewFsrsCard(first, 0.2, later);
    const easy = reviewFsrsCard(first, 1, later);
    expect(reviewFsrsCard(first, 1, later)).toEqual(easy);
    expect(Date.parse(easy.nextReviewAt)).toBeGreaterThan(Date.parse(again.nextReviewAt));
    expect(again.card.last_review).toBe(later);
  });
});

describe('BE-ENG-04 mastery_events', () => {
  it('BE-ENG-04 every score or status change produces an event row', () => {
    const u = applyEvidence(base(), ev({ result: 1, difficulty: 2, sourceId: 'ans1' }));
    expect(u.event).toEqual({
      studentId: 's1',
      objectiveId: 'o1',
      source: 'practice',
      sourceId: 'ans1',
      scoreBefore: 0,
      scoreAfter: u.record.score,
      statusAfter: 'in_progress',
      createdAt: ev().at,
    });
    expect(toMasteryEventRow(u.event!)).toEqual({
      student_id: 's1',
      objective_id: 'o1',
      source: 'practice',
      source_id: 'ans1',
      score_before: 0,
      score_after: u.record.score,
      status_after: 'in_progress',
      created_at: ev().at,
    });
  });

  it('BE-ENG-04 no event when nothing changed', () => {
    const r = { ...base(), status: 'in_progress' as const, score: 0, evidenceCount: 1 };
    const u = applyEvidence(r, ev({ result: 0, difficulty: 3 }));
    expect(u.record.score).toBe(0);
    expect(u.event).toBeNull();
  });

  it('BE-ENG-04 maps a record to mastery columns', () => {
    const u = applyEvidence(base(), ev());
    expect(toMasteryRow(u.record)).toMatchObject({
      student_id: 's1',
      objective_id: 'o1',
      status: 'in_progress',
      evidence_count: 1,
      seen_in_session: false,
      assessed: false,
      next_review_at: u.record.nextReviewAt,
      fsrs_card: u.record.fsrsCard,
    });
  });
});

describe('BE-ENG-05 achievements', () => {
  const at = '2026-12-01T15:00:00.000Z';
  it('BE-ENG-05 topic mastered when the last objective becomes mastered', () => {
    expect(
      detectTopicMastered({
        topicId: 't1',
        statusesBefore: ['mastered', 'in_progress'],
        statusesAfter: ['mastered', 'mastered'],
        at,
      }),
    ).toEqual({ kind: 'topic_mastered', objectiveId: null, topicId: 't1', earnedAt: at });
    expect(
      detectTopicMastered({
        topicId: 't1',
        statusesBefore: ['mastered'],
        statusesAfter: ['mastered'],
        at,
      }),
    ).toBeNull();
    expect(
      detectTopicMastered({ topicId: 't1', statusesBefore: [], statusesAfter: [], at }),
    ).toBeNull();
    expect(
      detectTopicMastered({
        topicId: 't1',
        statusesBefore: ['in_progress'],
        statusesAfter: ['in_progress'],
        at,
      }),
    ).toBeNull();
  });

  it('BE-ENG-05 weekly goal met only when crossing the goal', () => {
    expect(detectWeeklyGoal({ goalMinutes: 60, minutesBefore: 50, minutesAfter: 65, at })).toEqual({
      kind: 'weekly_goal',
      objectiveId: null,
      topicId: null,
      earnedAt: at,
    });
    expect(
      detectWeeklyGoal({ goalMinutes: 60, minutesBefore: 60, minutesAfter: 70, at }),
    ).toBeNull();
    expect(
      detectWeeklyGoal({ goalMinutes: 60, minutesBefore: 10, minutesAfter: 20, at }),
    ).toBeNull();
    expect(
      detectWeeklyGoal({ goalMinutes: null, minutesBefore: 0, minutesAfter: 100, at }),
    ).toBeNull();
    expect(
      detectWeeklyGoal({ goalMinutes: 0, minutesBefore: 0, minutesAfter: 100, at }),
    ).toBeNull();
  });
});
