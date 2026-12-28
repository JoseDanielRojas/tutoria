import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  SessionMessage,
  SessionState,
  TurnRequest,
  TutorEvent,
  UiComponent,
  UiQuestion,
  type TutorEventName,
} from '../index.ts';

/** Every property name reachable in a schema's JSON Schema (objects, arrays, unions). */
function propertyNames(schema: z.ZodType): string[] {
  const names: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === 'properties' && value !== null && typeof value === 'object') {
        names.push(...Object.keys(value));
      }
      walk(value);
    }
  };
  walk(z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }));
  return names;
}

/** Anything that could carry the answer of a question (DB-12 `question_keys` fields and more). */
const ANSWER_FIELD =
  /answer|key|correct|solution|rubric|explanation|expected|accepted|order$|pairs|trueFalse|value/i;

const question = {
  kind: 'question',
  questionId: '9a000000-0000-0000-0000-000000000001',
  type: 'single_choice',
  stem: '¿Cuánto es 1/2 + 1/4?',
  options: [
    { id: 'a', text: '3/4' },
    { id: 'b', text: '2/6' },
  ],
  difficulty: 1,
  allowPhoto: false,
  allowDictation: false,
};

describe('Tutoring contracts (§6.1-6.3)', () => {
  it('BE-TUT-05 question schemas sent to the client have no answer-key fields', () => {
    // Guard against a vacuous pass: the walker sees nested question fields.
    expect(propertyNames(UiComponent)).toEqual(
      expect.arrayContaining(['questionId', 'stem', 'options', 'matchTargets', 'blocks']),
    );
    // SessionState minus the student's own echoed input (TurnInput has e.g. `pairs` the student sent).
    const resumable = SessionState.extend({
      messages: z.array(SessionMessage.omit({ input: true })),
    });
    for (const schema of [UiQuestion, UiComponent, resumable]) {
      expect(propertyNames(schema).filter((n) => ANSWER_FIELD.test(n))).toEqual([]);
    }
  });

  it('BE-TUT-05 no SSE event except grading.result (sent after the answer) has answer fields', () => {
    expect(TutorEvent.options.length).toBe(8);
    for (const option of TutorEvent.options) {
      const name: TutorEventName = option.shape.event.value;
      const leaked = propertyNames(option).filter((n) => ANSWER_FIELD.test(n));
      expect(leaked, name).toEqual(name === 'grading.result' ? ['correct'] : []);
    }
  });

  it('BE-TUT-05 a question carrying an answer key is rejected (strict schema)', () => {
    expect(UiQuestion.safeParse(question).success).toBe(true);
    expect(
      UiQuestion.safeParse({ ...question, answer_key: { correctOptionIds: ['a'] } }).success,
    ).toBe(false);
    expect(UiComponent.safeParse({ ...question, correctOptionIds: ['a'] }).success).toBe(false);
  });

  it('BE-TUT-02 TurnRequest needs a uuid clientTurnId and a known input kind', () => {
    const clientTurnId = '7a000000-0000-0000-0000-000000000001';
    expect(TurnRequest.safeParse({ clientTurnId, input: { kind: 'start' } }).success).toBe(true);
    expect(
      TurnRequest.safeParse({
        clientTurnId,
        input: { kind: 'match', questionId: question.questionId, pairs: [['a', 'x']] },
      }).success,
    ).toBe(true);
    expect(TurnRequest.safeParse({ clientTurnId: 'x', input: { kind: 'start' } }).success).toBe(
      false,
    );
    expect(TurnRequest.safeParse({ clientTurnId, input: { kind: 'speak' } }).success).toBe(false);
    expect(
      TurnRequest.safeParse({ clientTurnId, input: { kind: 'text', text: '', via: 'keyboard' } })
        .success,
    ).toBe(false);
  });

  it('§6.2 TutorEvent validates each event payload', () => {
    expect(
      TutorEvent.safeParse({
        event: 'ui.component',
        data: { kind: 'suggest_break', reason: 'frustration' },
      }).success,
    ).toBe(true);
    expect(
      TutorEvent.safeParse({ event: 'error', data: { code: 'AI_UNAVAILABLE', retryable: true } })
        .success,
    ).toBe(true);
    expect(TutorEvent.safeParse({ event: 'message.delta', data: {} }).success).toBe(false);
  });
});
