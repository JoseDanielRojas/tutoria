import { createAiClient, InMemoryUsageRepository, type AnswerKey } from '@tutoria/ai';
import { FakeClaudeTransport, fakeMessage, noSleep, textBlock } from '@tutoria/ai/testing';
import type { AnswerInput, QuestionType } from '@tutoria/contracts';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors.ts';
import { assertAnswerFits, gradeAnswer } from './grade.ts';
import type { QuestionBody } from './question-body.ts';

const FAMILY = 'fam-grade';

function ai(llm?: Record<string, unknown>) {
  const transport = new FakeClaudeTransport(
    llm ? [fakeMessage({ content: [textBlock(JSON.stringify(llm))] })] : [],
  );
  return {
    transport,
    client: createAiClient({
      transport,
      usage: new InMemoryUsageRepository({ [FAMILY]: 20 }),
      sleep: noSleep,
    }),
  };
}

const llmOk = {
  score: 0.9,
  correct: true,
  feedback: 'Bien',
  steps: [{ ok: true, comment: 'ok' }],
  misconceptionTags: [],
  computedValues: [],
};

const body = (type: QuestionType, extra: Partial<QuestionBody> = {}): QuestionBody => ({
  type,
  stem: 's',
  difficulty: 2,
  allowPhoto: false,
  ...extra,
});

const options = [
  { id: 'a', text: 'x' },
  { id: 'b', text: 'y' },
  { id: 'c', text: 'z' },
];

async function grade(
  type: QuestionType,
  answerKey: AnswerKey,
  input: AnswerInput,
  opts: { llm?: Record<string, unknown>; subjectCode?: string; body?: Partial<QuestionBody> } = {},
) {
  const { client, transport } = ai(opts.llm);
  const result = await gradeAnswer(client, {
    familyId: FAMILY,
    studentId: 'stu',
    level: 'primary',
    subjectCode: opts.subjectCode ?? 'science',
    type,
    body: body(type, opts.body),
    key: { answerKey, rubric: null, explanation: 'porque sí' },
    input,
    photoUrl: 'https://storage.test/x.jpg',
  });
  return { result, calls: transport.calls.length };
}

describe('BE-GRD-01 rule graders per question type', () => {
  it('BE-GRD-01 single and multiple choice', async () => {
    const s = await grade(
      'single_choice',
      { correctOptionIds: ['b'] },
      { kind: 'choice', optionIds: ['b'] },
    );
    expect(s.result).toMatchObject({
      correct: true,
      score: 1,
      gradedBy: 'rule',
      feedback: 'porque sí',
    });
    expect(s.calls).toBe(0);
    const m = await grade(
      'multiple_choice',
      { correctOptionIds: ['a', 'c'] },
      { kind: 'choice', optionIds: ['a'] },
    );
    expect(m.result).toMatchObject({ correct: false, score: 0.5 });
  });

  it('BE-GRD-01 fill blanks keep accents only for Spanish orthography', async () => {
    const key = { blanks: ['canción'] };
    const input: AnswerInput = { kind: 'fill', blanks: ['cancion'] };
    expect((await grade('fill_blanks', key, input)).result.correct).toBe(true);
    expect(
      (await grade('fill_blanks', key, input, { subjectCode: 'spanish' })).result.correct,
    ).toBe(false);
  });

  it('BE-GRD-01 ordering and matching', async () => {
    const o = await grade(
      'ordering',
      { order: ['i1', 'i2', 'i3'] },
      { kind: 'order', itemIds: ['i1', 'i3', 'i2'] },
    );
    expect(o.result).toMatchObject({ correct: false });
    const m = await grade(
      'matching',
      { pairs: [{ left: 'l1', right: 'r1' }] },
      { kind: 'match', pairs: [['l1', 'r1']] },
    );
    expect(m.result).toMatchObject({ correct: true, gradedBy: 'rule' });
  });

  it('BE-GRD-01 true/false: missing justification is half credit; with one the LLM grades it', async () => {
    const none = await grade(
      'true_false_justify',
      { trueFalse: true },
      { kind: 'choice', optionIds: ['true'] },
    );
    expect(none.result).toMatchObject({ correct: false, score: 0.5 });
    expect(none.calls).toBe(0);
    const withJ = await grade(
      'true_false_justify',
      { trueFalse: true },
      { kind: 'choice', optionIds: ['true'], justification: 'porque' },
      { llm: llmOk },
    );
    expect(withJ.result).toMatchObject({ correct: true, score: 0.95, gradedBy: 'llm' });
  });
});

describe('BE-GRD-02 math grader', () => {
  it('BE-GRD-02 short answers compare by value with mathjs', async () => {
    const r = await grade('short_answer', { value: '7/8' }, { kind: 'text', text: '14/16' });
    expect(r.result).toMatchObject({ correct: true, gradedBy: 'math' });
    expect(r.calls).toBe(0);
  });

  it('BE-GRD-02 typed procedures are checked step by step', async () => {
    const ok = await grade(
      'math_procedure',
      { value: 'x = 2' },
      {
        kind: 'steps',
        steps: ['2x + 3 = 7', '2x = 4', 'x = 2'],
      },
    );
    expect(ok.result).toMatchObject({ correct: true, score: 1, gradedBy: 'math' });
    const slip = await grade(
      'math_procedure',
      { value: 'x = 2' },
      {
        kind: 'steps',
        steps: ['2x + 3 = 7', '2x = 10', 'x = 2'],
      },
    );
    expect(slip.result).toMatchObject({ correct: false, score: 0.7 });
    expect(slip.result.steps.map((s) => s.ok)).toEqual([true, false, false]);
  });
});

describe('BE-GRD-03 LLM grader', () => {
  it('BE-GRD-03 open answers go to the LLM; a wrong computation overrides its verdict', async () => {
    const r = await grade(
      'open_answer',
      { modelAnswer: 'm' },
      { kind: 'text', text: 'respuesta' },
      { llm: { ...llmOk, computedValues: ['1/2 + 1/2 = 2/4'] } },
    );
    expect(r.result).toMatchObject({ correct: false, score: 0.5, gradedBy: 'llm' });
  });

  it('BE-GRD-03 non-math short answers try a normalized match before the LLM', async () => {
    const hit = await grade(
      'short_answer',
      { value: 'San José' },
      { kind: 'text', text: 'san jose' },
    );
    expect(hit).toMatchObject({ result: { correct: true, gradedBy: 'rule' }, calls: 0 });
    const miss = await grade(
      'short_answer',
      { value: 'San José' },
      { kind: 'text', text: 'la capital' },
      { llm: llmOk },
    );
    expect(miss).toMatchObject({ result: { gradedBy: 'llm' }, calls: 1 });
  });

  it('BE-GRD-03 photo answers send the signed image URL to the grader', async () => {
    const { client, transport } = ai(llmOk);
    const r = await gradeAnswer(client, {
      familyId: FAMILY,
      studentId: 'stu',
      level: 'primary',
      subjectCode: 'math',
      type: 'photo_answer',
      body: body('photo_answer', { allowPhoto: true }),
      key: { answerKey: { modelAnswer: 'm' }, rubric: 'r', explanation: null },
      input: { kind: 'photo', uploadId: '00000000-0000-4000-8000-000000000001' },
      photoUrl: 'https://storage.test/x.jpg',
    });
    expect(r.gradedBy).toBe('llm');
    expect(JSON.stringify(transport.calls[0]?.request.messages)).toContain(
      'https://storage.test/x.jpg',
    );
  });
});

describe('BE-GRD-01 answer shape checks', () => {
  it.each([
    ['single_choice', { kind: 'text', text: 'x' }],
    ['single_choice', { kind: 'choice', optionIds: ['a', 'b'] }],
    ['single_choice', { kind: 'choice', optionIds: ['zz'] }],
    ['fill_blanks', { kind: 'fill', blanks: ['a', 'b'] }],
    ['open_answer', { kind: 'photo', uploadId: '00000000-0000-4000-8000-000000000001' }],
  ] as const)('BE-GRD-01 rejects %s with %j', (type, input) => {
    expect(() =>
      assertAnswerFits(type, body(type, { options, blanks: 1 }), input as AnswerInput),
    ).toThrow(AppError);
  });

  it('BE-GRD-01 accepts a photo where the question allows it', () => {
    expect(() =>
      assertAnswerFits('open_answer', body('open_answer', { allowPhoto: true }), {
        kind: 'photo',
        uploadId: '00000000-0000-4000-8000-000000000001',
      }),
    ).not.toThrow();
  });
});
