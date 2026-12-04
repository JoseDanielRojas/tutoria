// Assessment composition and scoring (specs/backend.md §7, BE-GRD-05, BE-GRD-07). Pure: the API
// loads objectives, mastery and the question bank, and persists what these functions return.
import { clampDifficulty, type Difficulty, type QuestionType } from './enums.ts';

/** BE-GRD-05: 5-10 questions per assessment. */
export const ASSESSMENT_MIN_ITEMS = 5;
export const ASSESSMENT_MAX_ITEMS = 10;

/** Difficulty of a question the student has not answered on this objective yet. */
export const DEFAULT_START_DIFFICULTY: Difficulty = 2;

/** BE-GRD-05 adaptive difficulty: correct → +1, wrong → −1, range 1-3. */
export const nextDifficulty = (current: Difficulty, correct: boolean): Difficulty =>
  clampDifficulty(current + (correct ? 1 : -1));

/** Starting difficulty for an objective from the last graded answer on it (if any). */
export const startDifficulty = (
  lastAnswer: { difficulty: Difficulty; correct: boolean } | null,
): Difficulty =>
  lastAnswer === null
    ? DEFAULT_START_DIFFICULTY
    : nextDifficulty(lastAnswer.difficulty, lastAnswer.correct);

/**
 * Question types rotated over the slots so an assessment mixes types (BE-GRD-05). Cheap,
 * deterministic types come first; open answers (LLM graded) appear only in longer assessments.
 */
export const MATH_TYPE_ROTATION: readonly QuestionType[] = [
  'single_choice',
  'short_answer',
  'math_procedure',
  'fill_blanks',
  'true_false_justify',
  'multiple_choice',
  'short_answer',
  'math_procedure',
  'single_choice',
  'open_answer',
];
export const DEFAULT_TYPE_ROTATION: readonly QuestionType[] = [
  'single_choice',
  'fill_blanks',
  'short_answer',
  'true_false_justify',
  'multiple_choice',
  'ordering',
  'matching',
  'single_choice',
  'open_answer',
  'fill_blanks',
];

export interface PlanObjective {
  objectiveId: string;
  /** Current mastery score 0-100 (0 when not seen). Weaker objectives get the extra slots. */
  masteryScore: number;
  difficulty: Difficulty;
}

export interface AssessmentSlot {
  position: number;
  objectiveId: string;
  type: QuestionType;
  difficulty: Difficulty;
}

/**
 * Number of items: two per pillar, clamped to 5-10. At least one per pillar always wins, so a
 * mock exam over more than 10 pillars has one item per pillar.
 */
export const assessmentSize = (objectiveCount: number): number =>
  objectiveCount <= 0
    ? 0
    : Math.max(
        objectiveCount,
        Math.min(ASSESSMENT_MAX_ITEMS, Math.max(ASSESSMENT_MIN_ITEMS, objectiveCount * 2)),
      );

/**
 * BE-GRD-05: one slot per pillar first, then extra slots for the weakest pillars, types rotated.
 * Slots of the same pillar are spread out (round robin) so it does not read as a block.
 */
export const planAssessment = (input: {
  objectives: readonly PlanObjective[];
  isMath: boolean;
}): AssessmentSlot[] => {
  const size = assessmentSize(input.objectives.length);
  if (size === 0) return [];
  const byWeakness = [...input.objectives].sort(
    (a, b) => a.masteryScore - b.masteryScore || a.objectiveId.localeCompare(b.objectiveId),
  );
  const counts = new Map<string, number>(input.objectives.map((o) => [o.objectiveId, 1]));
  for (let extra = size - input.objectives.length, i = 0; extra > 0; extra--, i++) {
    const o = byWeakness[i % byWeakness.length];
    /* v8 ignore next -- byWeakness is non-empty when size > 0 */
    if (!o) break;
    counts.set(o.objectiveId, (counts.get(o.objectiveId) ?? 0) + 1);
  }
  const rotation = input.isMath ? MATH_TYPE_ROTATION : DEFAULT_TYPE_ROTATION;
  const slots: AssessmentSlot[] = [];
  for (let round = 0; slots.length < size; round++) {
    for (const o of input.objectives) {
      if ((counts.get(o.objectiveId) ?? 0) <= round) continue;
      slots.push({
        position: slots.length,
        objectiveId: o.objectiveId,
        type: rotation[slots.length % rotation.length] ?? 'single_choice',
        difficulty: o.difficulty,
      });
    }
  }
  return slots;
};

export interface BankQuestion {
  questionId: string;
  objectiveId: string;
  type: QuestionType;
  difficulty: Difficulty;
}

export interface FilledSlot extends AssessmentSlot {
  /** Reused unseen question (BE-GRD-07), or null when a new one must be generated. */
  questionId: string | null;
}

/**
 * BE-GRD-07: reuse the student's unseen questions for an objective before generating new ones.
 * Prefers the slot's difficulty, then the nearest one. A reused question keeps its own type and
 * difficulty. `bank` must contain only questions the student has never seen.
 */
export const fillFromBank = (
  slots: readonly AssessmentSlot[],
  bank: readonly BankQuestion[],
): FilledSlot[] => {
  const left = [...bank];
  return slots.map((slot) => {
    let best = -1;
    let bestDistance = Infinity;
    left.forEach((q, i) => {
      if (q.objectiveId !== slot.objectiveId) return;
      const distance = Math.abs(q.difficulty - slot.difficulty);
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    const q = best >= 0 ? left.splice(best, 1)[0] : undefined;
    return q
      ? { ...slot, questionId: q.questionId, type: q.type, difficulty: q.difficulty }
      : { ...slot, questionId: null };
  });
};

export interface ItemOutcome {
  objectiveId: string;
  /** 0..1, null when the item was not answered (counts as 0). */
  score: number | null;
}

export interface ObjectiveOutcome {
  objectiveId: string;
  items: number;
  answered: number;
  /** Mean item score 0..1 (unanswered items count as 0). */
  result: number;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Results per pillar at submit (BE-GRD-05), in first-appearance order. */
export const outcomesByObjective = (items: readonly ItemOutcome[]): ObjectiveOutcome[] => {
  const acc = new Map<string, { items: number; answered: number; sum: number }>();
  for (const it of items) {
    const a = acc.get(it.objectiveId) ?? { items: 0, answered: 0, sum: 0 };
    a.items += 1;
    if (it.score !== null) {
      a.answered += 1;
      a.sum += Math.min(1, Math.max(0, it.score));
    }
    acc.set(it.objectiveId, a);
  }
  return [...acc].map(([objectiveId, a]) => ({
    objectiveId,
    items: a.items,
    answered: a.answered,
    result: round3(a.sum / a.items),
  }));
};

/** Overall assessment score 0-100 (numeric(5,2)): mean of item scores, unanswered = 0. */
export const assessmentScore = (items: readonly ItemOutcome[]): number => {
  if (items.length === 0) return 0;
  const sum = items.reduce((s, it) => s + Math.min(1, Math.max(0, it.score ?? 0)), 0);
  return Math.round((sum / items.length) * 10_000) / 100;
};
