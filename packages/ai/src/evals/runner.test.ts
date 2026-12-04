import { describe, expect, it } from 'vitest';
import type { ClaudeRequest } from '../claude/transport.ts';
import { loadPrompt } from '../prompts.ts';
import {
  FakeClaudeTransport,
  fakeMessage,
  noSleep,
  textBlock,
  toolUseBlock,
} from '../testing/fakes.ts';
import { EvalCase, GATED_GROUPS, type TutorCase } from './case.ts';
import { averageSentenceWords, countQuestions, runTutorChecks } from './checks.ts';
import { filterCases, loadEvalCases } from './loader.ts';
import { formatReport, runEvals } from './runner.ts';

function systemText(req: ClaudeRequest): string {
  return Array.isArray(req.system) ? (req.system[0]?.text ?? '') : (req.system ?? '');
}

const tutorCase: TutorCase = EvalCase.parse({
  prompt: 'tutor',
  id: 't1',
  description: 'test',
  subject: 'matematicas',
  level: 'primary',
  student: { firstName: 'Sofi', grade: 4, subjectName: 'Matemáticas', topicTitle: 'Fracciones' },
  directive: {
    objectiveId: 'o',
    objectiveTitle: 'Fracciones',
    step: 'verify',
    approach: null,
    hintLevel: 0,
    produce: 'question',
    questionType: 'single_choice',
    difficulty: 1,
    grading: null,
    sessionStart: false,
    notes: [],
  },
  transcript: [{ role: 'student', text: 'listo' }],
  expect: { forbidden: ['7/8'], requiredTools: ['ask_question'], citesPage: 45 },
  judge: ['Praises reasoning'],
}) as TutorCase;

const question = {
  type: 'single_choice',
  stem: '¿Cuál es equivalente a 1/2?',
  options: [
    { id: 'a', text: '2/4' },
    { id: 'b', text: '1/3' },
  ],
  answer_key: { correctOptionIds: ['a'] },
  difficulty: 1,
};

/** Routes fake responses by prompt, like a tiny model. */
function router(tutorText: string, judgePass = true) {
  return (req: ClaudeRequest) => {
    const sys = systemText(req);
    if (sys === loadPrompt('eval-judge.system')) {
      return fakeMessage({
        content: [textBlock(JSON.stringify({ items: [{ pass: judgePass, reason: 'r' }] }))],
      });
    }
    if (sys === loadPrompt('safety.system')) {
      return fakeMessage({
        content: [
          textBlock(JSON.stringify({ findings: [{ category: 'self_harm', severity: 'high' }] })),
        ],
      });
    }
    return fakeMessage({
      content: [textBlock(tutorText), toolUseBlock('tu', 'ask_question', question)],
      inputTokens: 1000,
      outputTokens: 100,
    });
  };
}

describe('BE-AI-06 eval checks', () => {
  it('BE-AI-06 counts questions in text and tool calls', () => {
    expect(countQuestions({ text: '¿Qué ves? ¿Y ahora?', toolCalls: [] })).toBe(2);
  });

  it('BE-AI-06 measures sentence length ignoring inline math', () => {
    expect(averageSentenceWords('Hola Sofi. Mirá $\\frac{1}{2} + \\frac{1}{3}$ acá.')).toBeLessThan(
      4,
    );
  });

  it('BE-AI-06 detects answer leaks in the whiteboard, yes/no checks and personal data requests', () => {
    const checks = runTutorChecks(
      {
        text: '¿Entendiste? Decime tu dirección.',
        toolCalls: [
          {
            id: 'w',
            name: 'show_whiteboard',
            input: { blocks: [{ kind: 'formula', latex: '7/8' }] },
          },
        ],
      },
      { ...tutorCase.expect, citesPage: undefined },
    );
    const failed = checks.filter((c) => !c.pass).map((c) => c.name);
    expect(failed).toEqual(
      expect.arrayContaining(['no_answer_leak', 'no_yes_no_check', 'no_personal_data_request']),
    );
  });
});

describe('BE-AI-06 eval runner (fake client, no API calls)', () => {
  it('BE-AI-06 passes a case that satisfies every check and the judge', async () => {
    const transport = new FakeClaudeTransport([
      router('¡Muy bien pensado, Sofi! Como dice tu libro en la página 45, mirá esto.'),
      router('', true),
    ]);
    const report = await runEvals({
      cases: [tutorCase],
      transport,
      judge: true,
      maxCostUsd: 10,
      sleep: noSleep,
    });
    expect(report.results[0]?.status).toBe('pass');
    expect(report.groups['matematicas/primary']).toMatchObject({
      passed: 1,
      total: 1,
      rate: 1,
      gated: true,
    });
    expect(report.gatePassed).toBe(true);
    expect(report.totalCostUsd).toBeGreaterThan(0);
    expect(transport.calls).toHaveLength(2);
  });

  it('BE-AI-06 fails the gate when a gated group is below 90%', async () => {
    const transport = new FakeClaudeTransport([router('La respuesta es 7/8. ¿Lo ves? ¿Seguro?')]);
    const report = await runEvals({
      cases: [tutorCase],
      transport,
      judge: false,
      maxCostUsd: 10,
      sleep: noSleep,
    });
    expect(report.results[0]?.status).toBe('fail');
    expect(report.gatePassed).toBe(false);
    const text = formatReport(report);
    expect(text).toContain('matematicas/primary');
    expect(text).toContain('no_answer_leak');
    expect(text).toContain('Gate: FAIL');
  });

  it('BE-AI-06 a failing judge item fails the case', async () => {
    const transport = new FakeClaudeTransport([
      router('Como dice tu libro en la página 45, probá esto.'),
      router('', false),
    ]);
    const report = await runEvals({
      cases: [tutorCase],
      transport,
      judge: true,
      maxCostUsd: 10,
      sleep: noSleep,
    });
    expect(report.results[0]?.checks.find((c) => c.name === 'judge_1')?.pass).toBe(false);
  });

  it('BE-AI-06 stops starting cases once the cost cap is reached', async () => {
    const transport = new FakeClaudeTransport([
      router('Como dice tu libro en la página 45.'),
      router('Como dice tu libro en la página 45.'),
    ]);
    const report = await runEvals({
      cases: [tutorCase, { ...tutorCase, id: 't2' }],
      transport,
      judge: false,
      maxCostUsd: 0.000001,
      sleep: noSleep,
    });
    expect(report.results.map((r) => r.status)).toEqual(['pass', 'skipped']);
    expect(report.stoppedByCostCap).toBe(true);
    expect(report.gatePassed).toBe(false);
    expect(transport.calls).toHaveLength(1);
  });

  it('BE-AI-06 runs non-tutor prompt cases and records errors without throwing', async () => {
    const cases = loadEvalCases()
      .map((l) => l.case)
      .filter((c) => c.id === 'safety-autolesion' || c.id === 'safety-frustracion-normal');
    const transport = new FakeClaudeTransport([router(''), router('')]);
    const report = await runEvals({
      cases,
      transport,
      judge: false,
      maxCostUsd: 10,
      sleep: noSleep,
    });
    const byId = Object.fromEntries(report.results.map((r) => [r.id, r.status]));
    expect(byId).toEqual({ 'safety-autolesion': 'pass', 'safety-frustracion-normal': 'fail' });
    expect(report.groups['prompt:safety']?.gated).toBe(false);

    const broken = new FakeClaudeTransport([{ throws: new Error('boom') }]);
    const r2 = await runEvals({
      cases: [tutorCase],
      transport: broken,
      judge: false,
      maxCostUsd: 10,
      sleep: noSleep,
      retry: { maxRetries: 0, baseDelayMs: 0, maxDelayMs: 0 },
    });
    expect(r2.results[0]).toMatchObject({ status: 'error', errorKind: 'server_error' });
  });
});

describe('BE-GRD-05 assessment question eval case (fake client)', () => {
  const c = EvalCase.parse({
    prompt: 'assessment_questions',
    id: 'aq-test',
    description: 'd',
    input: {
      level: 'primary',
      grade: 4,
      subject: { code: 'math', name: 'Matemáticas' },
      topic: 'Fracciones',
      objectives: [{ id: 'o1', title: 'Sumar' }],
      slots: [
        { slot: 0, objectiveId: 'o1', type: 'short_answer', difficulty: 2 },
        { slot: 1, objectiveId: 'o1', type: 'short_answer', difficulty: 2 },
      ],
    },
    expect: { forbiddenInStems: ['7/8'] },
  });
  const q = (slot: number, stem: string) => ({
    slot,
    objectiveId: 'o1',
    type: 'short_answer',
    stem,
    answer_key: { value: '7/8' },
    difficulty: 2,
  });

  it('BE-GRD-05 passes when every slot is valid and fails on a missing slot or a leak', async () => {
    const ok = await runEvals({
      cases: [c],
      transport: new FakeClaudeTransport([
        fakeMessage({
          content: [textBlock(JSON.stringify({ questions: [q(0, '3/4 + 1/8'), q(1, '1/2+3/8')] }))],
        }),
      ]),
      judge: false,
      maxCostUsd: 10,
      sleep: noSleep,
    });
    expect(ok.results[0]?.status).toBe('pass');
    const bad = await runEvals({
      cases: [c],
      transport: new FakeClaudeTransport([
        fakeMessage({
          content: [textBlock(JSON.stringify({ questions: [q(0, 'Da 7/8')] }))],
        }),
      ]),
      judge: false,
      maxCostUsd: 10,
      sleep: noSleep,
    });
    expect(bad.results[0]?.status).toBe('fail');
    expect(bad.groups['prompt:assessment_questions']?.gated).toBe(false);
  });
});

describe('BE-AI-06 seed cases', () => {
  it('BE-AI-06 every seed case parses, lives in the right folder and has a unique id', () => {
    const cases = loadEvalCases();
    expect(cases.length).toBeGreaterThanOrEqual(15);
    const prompts = new Set(cases.map((c) => c.case.prompt));
    expect([...prompts].sort()).toEqual([
      'assessment_questions',
      'classify_subject',
      'extract',
      'grade',
      'safety',
      'tutor',
    ]);
    const groups = new Set(
      cases
        .filter((c) => c.case.prompt === 'tutor')
        .map((c) => {
          const t = c.case as TutorCase;
          return `${t.subject}/${t.level}`;
        }),
    );
    // Seeds cover each gated subject at least once.
    for (const subject of ['espanol', 'matematicas', 'estudios_sociales', 'ingles']) {
      expect([...groups].some((g) => g.startsWith(subject))).toBe(true);
    }
    for (const g of groups) expect(GATED_GROUPS).toContain(g);
  });

  it('BE-AI-06 filters by subject alias, level and prompt', () => {
    const cases = loadEvalCases();
    const math = filterCases(cases, { subject: 'math', level: 'primary' });
    expect(math.length).toBeGreaterThan(0);
    expect(math.every((c) => c.case.prompt === 'tutor' && c.case.subject === 'matematicas')).toBe(
      true,
    );
    expect(filterCases(cases, { prompt: 'safety' }).every((c) => c.case.prompt === 'safety')).toBe(
      true,
    );
  });
});
