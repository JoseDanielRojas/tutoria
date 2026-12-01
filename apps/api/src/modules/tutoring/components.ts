// UI components the server builds itself from engine output (§6.3, BE-ENG-15, BE-ENG-16), and
// the sanitizing of model tool calls into client components (BE-TUT-05). Pure.
import type { AskQuestionInput, ShowWhiteboardInput } from '@tutoria/ai';
import { splitQuestion } from '@tutoria/ai';
import { UiQuestion, UiWhiteboard, type QuestionType, type UiComponent } from '@tutoria/contracts';
import type { Difficulty, SessionEngineState, StepResult } from '@tutoria/engine';
import { translate, type Locale } from '@tutoria/i18n';

/** Question types answered with typed text, so dictation makes sense. */
const DICTATION_TYPES: readonly QuestionType[] = [
  'short_answer',
  'open_answer',
  'true_false_justify',
  'fill_blanks',
];

export function pillarProgress(
  state: SessionEngineState,
  titles: ReadonlyMap<string, string>,
): UiComponent {
  return {
    kind: 'pillar_progress',
    pillars: [...state.pillars]
      .sort((a, b) => a.position - b.position)
      .map((p) => ({
        objectiveId: p.objectiveId,
        title: titles.get(p.objectiveId) ?? '',
        status: p.status,
      })),
  };
}

/** Components the engine asks for this turn: break suggestion, summary, assessment invite. */
export function engineComponents(
  step: StepResult,
  titles: ReadonlyMap<string, string>,
  topicTitle: string,
  locale: Locale,
): UiComponent[] {
  const out: UiComponent[] = [];
  const d = step.directive;
  if (d.kind === 'pillar' && d.support === 'suggest_break') {
    out.push({ kind: 'suggest_break', reason: 'frustration' });
  }
  if (d.kind !== 'session_summary') return out;
  const pillars = [...step.state.pillars].sort((a, b) => a.position - b.position);
  const understood = pillars.filter((p) => p.status === 'understood');
  const touched = pillars.filter((p) => p.status !== 'pending');
  const ideas = (understood.length > 0 ? understood : touched)
    .slice(0, 3)
    .map((p) => titles.get(p.objectiveId) ?? '')
    .filter((t) => t !== '');
  let nextStep = translate('tutor.summary.nextStep.continue', {}, locale);
  if (d.assessmentReady) {
    nextStep = translate(
      d.assessmentReady.unprepared
        ? 'tutor.summary.nextStep.reinforce'
        : 'tutor.summary.nextStep.assessment',
      {},
      locale,
    );
  }
  out.push({
    kind: 'session_summary',
    ideas: ideas.length > 0 ? ideas : [topicTitle],
    ...(understood.length > 0
      ? {
          achievement: translate(
            'tutor.summary.achievement',
            { understood: understood.length, total: pillars.length },
            locale,
          ),
        }
      : {}),
    nextStep,
  });
  if (d.assessmentReady) {
    out.push({
      kind: 'assessment_ready',
      topicId: d.assessmentReady.topicId,
      unprepared: d.assessmentReady.unprepared,
    });
  }
  return out;
}

export function whiteboardComponent(input: ShowWhiteboardInput): UiComponent | null {
  const parsed = UiWhiteboard.safeParse({ kind: 'whiteboard', blocks: input.blocks });
  return parsed.success ? parsed.data : null;
}

/**
 * Splits an `ask_question` call into the client component (no answer fields, BE-TUT-05) and the
 * server-only key. The engine's difficulty wins over the model's.
 */
export function questionFromTool(
  input: AskQuestionInput,
  questionId: string,
  difficulty: Difficulty | null,
): {
  component: UiQuestion;
  body: Record<string, unknown>;
  key: { answerKey: AskQuestionInput['answer_key']; rubric: string | null };
  difficulty: Difficulty;
} {
  const d: Difficulty = difficulty ?? (input.difficulty === 3 ? 3 : input.difficulty === 2 ? 2 : 1);
  const { body, key } = splitQuestion({ ...input, difficulty: d });
  // true/false questions are answered with option ids `true` / `false` (UiQuestion doc).
  if (body.type === 'true_false_justify') delete body.options;
  const component = UiQuestion.parse({
    kind: 'question',
    questionId,
    type: body.type,
    stem: body.stem,
    ...(body.options ? { options: body.options } : {}),
    ...(body.blanks === undefined ? {} : { blanks: body.blanks }),
    ...(body.items ? { items: body.items } : {}),
    ...(body.matchTargets ? { matchTargets: body.matchTargets } : {}),
    difficulty: d,
    allowPhoto: body.allowPhoto,
    allowDictation: DICTATION_TYPES.includes(body.type),
  });
  return { component, body: { ...body }, key, difficulty: d };
}
