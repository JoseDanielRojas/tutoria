import { describe, expect, it } from 'vitest';
import { createAiClient } from '../claude/client.ts';
import { MODELS } from '../models.ts';
import { FakeClaudeTransport, fakeMessage, noSleep, textBlock } from '../testing/fakes.ts';
import { InMemoryUsageRepository } from '../usage.ts';
import {
  classifySubject,
  extractPage,
  gradeOpenAnswer,
  requiresSafetyProtocol,
  screenStudentMessage,
  summarizeSession,
  tagChunkObjectives,
} from './structured.ts';

const FAMILY = 'fam-1';
const subjects = [
  { code: 'MAT', name: 'Matemáticas' },
  { code: 'ESP', name: 'Español' },
];

function setup(json: unknown) {
  const transport = new FakeClaudeTransport([
    fakeMessage({ content: [textBlock(JSON.stringify(json))] }),
  ]);
  const usage = new InMemoryUsageRepository({ [FAMILY]: 20 });
  const ai = createAiClient({ transport, usage, sleep: noSleep });
  return { ai, transport, usage };
}

const extraction = {
  text: 'Fracciones equivalentes...',
  legibility: 0.4,
  language: 'es',
  subjectGuess: 'XYZ',
  topicGuess: 'Fracciones equivalentes',
  objectives: [{ title: 'Identificar' }, { title: 'Comparar' }, { title: 'Simplificar' }],
  warnings: [],
};

describe('BE-ING-02 BE-ING-03 extractPage', () => {
  it('BE-ING-02 uses the EXTRACT model with the page image and a strict schema', async () => {
    const { ai, transport, usage } = setup({ ...extraction, legibility: 0.9, subjectGuess: 'MAT' });
    const res = await extractPage(ai, {
      familyId: FAMILY,
      studentId: 'stu',
      page: { kind: 'image_url', url: 'https://storage.example/signed' },
      subjects,
    });
    const req = transport.calls[0]?.request;
    expect(req?.model).toBe(MODELS.EXTRACT.id);
    expect(req?.output_config?.format?.type).toBe('json_schema');
    expect(JSON.stringify(req?.messages)).toContain('"type":"image"');
    expect(res.subjectGuess).toBe('MAT');
    expect(res.warnings).toEqual([]);
    expect(usage.rows[0]?.feature).toBe('extract');
  });

  it('BE-ING-03 adds ILLEGIBLE_PAGE below 0.5 legibility and drops unknown subject codes', async () => {
    const { ai } = setup(extraction);
    const res = await extractPage(ai, {
      familyId: FAMILY,
      studentId: null,
      page: { kind: 'text', text: 'x' },
      subjects,
    });
    expect(res.warnings).toContain('ILLEGIBLE_PAGE');
    expect(res.subjectGuess).toBeNull();
  });

  it('BE-ING-02 rejects fewer than 3 objectives', async () => {
    const { ai } = setup({ ...extraction, objectives: [{ title: 'a' }] });
    await expect(
      extractPage(ai, {
        familyId: FAMILY,
        studentId: null,
        page: { kind: 'text', text: 'x' },
        subjects,
      }),
    ).rejects.toMatchObject({ kind: 'invalid_output' });
  });
});

describe('BE-CAL-03 BE-ING-06 classification', () => {
  it('BE-CAL-03 classifies with the CLASSIFY model and nulls unknown codes', async () => {
    const { ai, transport } = setup({ subjectCode: 'BIO', eventType: 'exam', confidence: 0.9 });
    const res = await classifySubject(ai, {
      familyId: FAMILY,
      studentId: null,
      title: 'Examen',
      subjects,
    });
    expect(transport.calls[0]?.request.model).toBe(MODELS.CLASSIFY.id);
    expect(res).toEqual({ subjectCode: null, eventType: 'exam', confidence: 0 });
  });

  it('BE-ING-06 keeps only known objective ids', async () => {
    const { ai } = setup({ objectiveIds: ['o1', 'o1', 'zzz'] });
    const ids = await tagChunkObjectives(ai, {
      familyId: FAMILY,
      studentId: 'stu',
      chunk: 'texto',
      objectives: [{ id: 'o1', title: 'Uno' }],
    });
    expect(ids).toEqual(['o1']);
  });
});

describe('BE-GRD-03 gradeOpenAnswer', () => {
  it('BE-GRD-03 uses the GRADER model and returns the validated grade', async () => {
    const grade = {
      score: 0.5,
      correct: false,
      feedback: 'Vas bien.',
      steps: [{ ok: true, comment: 'bien' }],
      misconceptionTags: ['suma_denominadores'],
      computedValues: ['1/2 + 1/3 = 2/5'],
    };
    const { ai, transport } = setup(grade);
    const res = await gradeOpenAnswer(ai, {
      familyId: FAMILY,
      studentId: 'stu',
      level: 'primary',
      question: { type: 'math_procedure', stem: '1/2 + 1/3' },
      answerKey: { value: '5/6' },
      rubric: null,
      answer: { kind: 'text', text: '2/5' },
      revealAnswer: false,
    });
    expect(transport.calls[0]?.request.model).toBe(MODELS.GRADER.id);
    expect(transport.calls[0]?.request.output_config?.effort).toBe('medium');
    expect(res).toEqual(grade);
  });
});

describe('BE-SAF-01 BE-SAF-02 safety pre-screen', () => {
  it('BE-SAF-01 screens with the CLASSIFY model even when the budget is exhausted', async () => {
    const { ai, usage, transport } = setup({
      findings: [{ category: 'self_harm', severity: 'high' }],
    });
    usage.setBudget(FAMILY, 0);
    const screen = await screenStudentMessage(ai, {
      familyId: FAMILY,
      studentId: 'stu',
      text: '...',
    });
    expect(transport.calls[0]?.request.model).toBe(MODELS.CLASSIFY.id);
    expect(requiresSafetyProtocol(screen)).toBe(true);
  });

  it('BE-SAF-02 triggers the protocol only for distress/self_harm/abuse at medium or higher', () => {
    expect(
      requiresSafetyProtocol({ findings: [{ category: 'distress', severity: 'medium' }] }),
    ).toBe(true);
    expect(requiresSafetyProtocol({ findings: [{ category: 'distress', severity: 'low' }] })).toBe(
      false,
    );
    expect(requiresSafetyProtocol({ findings: [{ category: 'bullying', severity: 'high' }] })).toBe(
      false,
    );
    expect(requiresSafetyProtocol({ findings: [] })).toBe(false);
  });
});

describe('BE-AI-05 summarizeSession', () => {
  it('BE-AI-05 caps the summary at 80 words with the SUMMARIZE model', async () => {
    const long = Array.from({ length: 120 }, (_, i) => `p${i}`).join(' ');
    const { ai, transport } = setup({ summary: long });
    const summary = await summarizeSession(ai, {
      familyId: FAMILY,
      studentId: 'stu',
      transcript: [{ role: 'student', text: 'hola' }],
    });
    expect(transport.calls[0]?.request.model).toBe(MODELS.SUMMARIZE.id);
    expect(summary.split(/\s+/)).toHaveLength(80);
  });
});
