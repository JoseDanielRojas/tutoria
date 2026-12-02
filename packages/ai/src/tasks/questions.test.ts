import { describe, expect, it } from 'vitest';
import { createAiClient } from '../claude/client.ts';
import { MODELS } from '../models.ts';
import { FakeClaudeTransport, fakeMessage, noSleep, textBlock } from '../testing/fakes.ts';
import { splitQuestion } from '../tools/tutor-tools.ts';
import { InMemoryUsageRepository } from '../usage.ts';
import { interestLabels } from '../interests.ts';
import { generateAssessmentQuestions, questionKeyProblems } from './questions.ts';

const FAMILY = 'fam-q';

function setup(json: unknown) {
  const transport = new FakeClaudeTransport([
    fakeMessage({ content: [textBlock(JSON.stringify(json))] }),
  ]);
  const usage = new InMemoryUsageRepository({ [FAMILY]: 20 });
  const ai = createAiClient({ transport, usage, sleep: noSleep });
  return { ai, transport, usage };
}

const input = {
  familyId: FAMILY,
  studentId: 'stu',
  level: 'primary' as const,
  grade: 4,
  subject: { code: 'math', name: 'Matemáticas' },
  topic: { title: 'Fracciones' },
  objectives: [
    { id: 'o1', title: 'Reconocer fracciones' },
    { id: 'o2', title: 'Sumar fracciones' },
  ],
  slots: [
    { slot: 0, objectiveId: 'o1', type: 'single_choice' as const, difficulty: 1 as const },
    { slot: 1, objectiveId: 'o2', type: 'true_false_justify' as const, difficulty: 2 as const },
    { slot: 2, objectiveId: 'o2', type: 'ordering' as const, difficulty: 2 as const },
    { slot: 3, objectiveId: 'o1', type: 'short_answer' as const, difficulty: 2 as const },
  ],
};

const single = {
  slot: 0,
  objectiveId: 'o1',
  type: 'single_choice',
  stem: '¿Cuál es igual a 1/2?',
  options: [
    { id: 'a', text: '2/4' },
    { id: 'b', text: '1/3' },
  ],
  answer_key: { correctOptionIds: ['a'] },
  explanation: '2/4 = 1/2',
  difficulty: 3,
};

describe('BE-GRD-05 generateAssessmentQuestions', () => {
  it('BE-GRD-05 uses the GRADER model with a strict schema and keeps valid slots only', async () => {
    const { ai, transport, usage } = setup({
      questions: [
        single,
        {
          slot: 1,
          objectiveId: 'o2',
          type: 'true_false_justify',
          stem: '1/2 + 1/4 = 2/6',
          answer_key: { trueFalse: false },
          rubric: 'Explica que se usa denominador común.',
          difficulty: 2,
        },
        // Wrong key: order references an item that does not exist.
        {
          slot: 2,
          objectiveId: 'o2',
          type: 'ordering',
          stem: 'Ordená los pasos',
          items: [
            { id: 'i1', text: 'A' },
            { id: 'i2', text: 'B' },
          ],
          answer_key: { order: ['i1', 'i9'] },
          difficulty: 2,
        },
        // Type does not match the slot.
        { ...single, slot: 3, type: 'single_choice' },
      ],
    });
    const out = await generateAssessmentQuestions(ai, input);
    const req = transport.calls[0]?.request;
    expect(req?.model).toBe(MODELS.GRADER.id);
    expect(req?.output_config?.format?.type).toBe('json_schema');
    expect(usage.rows[0]?.feature).toBe('grade');
    expect(out.map((q) => q.slot)).toEqual([0, 1]);
    // Difficulty comes from the slot, true/false options are fixed by the server.
    expect(out[0]?.question.difficulty).toBe(1);
    expect(out[1]?.question.options?.map((o) => o.id)).toEqual(['true', 'false']);
    expect(out[0]?.explanation).toBe('2/4 = 1/2');
  });

  it('BE-TUT-05 the client body of a generated question has no key', async () => {
    const { ai } = setup({ questions: [single] });
    const [q] = await generateAssessmentQuestions(ai, input);
    if (!q) throw new Error('expected a question');
    const { body, key } = splitQuestion(q.question);
    expect(JSON.stringify(body)).not.toContain('correctOptionIds');
    expect(key.answerKey.correctOptionIds).toEqual(['a']);
  });

  it('BE-GRD-05 M01-R05 sends interest labels and the cleaned extra interest, never ids', async () => {
    const { ai, transport } = setup({ questions: [single] });
    await generateAssessmentQuestions(ai, {
      ...input,
      interests: interestLabels(['soccer', 'space']),
      interestOther: ' volcanes\n',
    });
    const sent = JSON.stringify(transport.calls[0]?.request.messages);
    expect(sent).toContain('Fútbol');
    expect(sent).toContain('El espacio');
    expect(sent).toContain('volcanes');
    expect(sent).not.toContain('soccer');

    const bare = setup({ questions: [single] });
    await generateAssessmentQuestions(bare.ai, input);
    expect(JSON.stringify(bare.transport.calls[0]?.request.messages)).not.toMatch(
      /studentInterests|studentOtherInterest/,
    );
  });

  it('BE-GRD-05 makes no call without slots', async () => {
    const { ai, transport } = setup({ questions: [] });
    expect(await generateAssessmentQuestions(ai, { ...input, slots: [] })).toEqual([]);
    expect(transport.calls).toHaveLength(0);
  });
});

describe('BE-GRD-05 questionKeyProblems', () => {
  const base = { stem: 's', difficulty: 2 };
  it.each([
    [
      { ...base, type: 'single_choice', answer_key: { correctOptionIds: ['a'] } },
      ['options', 'key'],
    ],
    [
      {
        ...base,
        type: 'multiple_choice',
        options: [
          { id: 'a', text: 'x' },
          { id: 'a', text: 'y' },
        ],
        answer_key: { correctOptionIds: [] },
      },
      ['duplicate_option_ids', 'key'],
    ],
    [{ ...base, type: 'fill_blanks', blanks: 2, answer_key: { blanks: ['x'] } }, ['key']],
    [
      {
        ...base,
        type: 'matching',
        items: [
          { id: 'l1', text: 'a' },
          { id: 'l2', text: 'b' },
        ],
        matchTargets: [
          { id: 'r1', text: 'c' },
          { id: 'r2', text: 'd' },
        ],
        answer_key: {
          pairs: [
            { left: 'l1', right: 'r1' },
            { left: 'l2', right: 'r2' },
          ],
        },
      },
      [],
    ],
    [{ ...base, type: 'math_procedure', answer_key: { modelAnswer: 'x' } }, ['key']],
    [{ ...base, type: 'open_answer', answer_key: {}, rubric: 'r' }, []],
    [{ ...base, type: 'photo_answer', answer_key: {} }, ['key']],
    [{ ...base, type: 'short_answer', answer_key: { value: '3' } }, []],
  ] as const)('BE-GRD-05 %#', (q, problems) => {
    expect(questionKeyProblems(q as Parameters<typeof questionKeyProblems>[0])).toEqual(problems);
  });
});
