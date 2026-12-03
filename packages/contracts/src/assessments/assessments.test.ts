import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AnswerInput,
  AnswerResponse,
  Assessment,
  AssessmentQuestion,
  CreateAssessmentRequest,
} from './index.ts';
import { Transcript } from '../progress/index.ts';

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

/** Answer key fields (packages/ai AnswerKey) and server-only grading inputs. */
const KEY_FIELD =
  /key|correctOption|trueFalse|modelAnswer|rubric|explanation|^value$|^order$|llm|answerKey/i;

const ID = '5a100000-0000-0000-0000-000000000000';

describe('BE-TUT-05 / DB-12 no answer keys in client-facing assessment schemas', () => {
  it.each([
    ['AssessmentQuestion', AssessmentQuestion],
    ['Assessment', Assessment],
    ['AnswerResponse', AnswerResponse],
    ['Transcript', Transcript],
  ] as const)('BE-TUT-05 %s has no key fields', (_name, schema) => {
    expect(propertyNames(schema).filter((n) => KEY_FIELD.test(n))).toEqual([]);
  });

  it('BE-TUT-05 parsing a question strips server fields', () => {
    const q = AssessmentQuestion.parse({
      questionId: ID,
      position: 0,
      objectiveId: ID,
      type: 'single_choice',
      stem: '¿?',
      options: [{ id: 'a', text: 'x' }],
      difficulty: 2,
      allowPhoto: false,
      allowDictation: true,
      answer_key: { correctOptionIds: ['a'] },
      rubric: 'r',
    });
    expect(JSON.stringify(q)).not.toMatch(/answer_key|rubric|correctOptionIds/);
  });
});

describe('BE-GRD-05 assessment requests', () => {
  it('BE-GRD-05 only mock exams take a timer', () => {
    const base = { studentId: ID, topicId: ID };
    expect(
      CreateAssessmentRequest.safeParse({ ...base, mode: 'mock_exam', timeLimitSeconds: 900 })
        .success,
    ).toBe(true);
    expect(
      CreateAssessmentRequest.safeParse({ ...base, mode: 'practice', timeLimitSeconds: 900 })
        .success,
    ).toBe(false);
    expect(CreateAssessmentRequest.safeParse({ ...base, mode: 'practice', extra: 1 }).success).toBe(
      false,
    );
  });

  it('BE-GRD-01 answer inputs are a closed union', () => {
    expect(AnswerInput.safeParse({ kind: 'choice', optionIds: ['a'] }).success).toBe(true);
    expect(AnswerInput.safeParse({ kind: 'match', pairs: [['l1', 'r1']] }).success).toBe(true);
    expect(AnswerInput.safeParse({ kind: 'photo', uploadId: ID }).success).toBe(true);
    expect(AnswerInput.safeParse({ kind: 'text', text: '  ' }).success).toBe(false);
    expect(AnswerInput.safeParse({ kind: 'choice', optionIds: ['a'], score: 1 }).success).toBe(
      false,
    );
  });
});
