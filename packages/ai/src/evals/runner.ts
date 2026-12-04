// Eval runner (BE-AI-06). Runs cases through the same code paths as production (runTutorTurn,
// structured tasks) with an injected transport, so tests use a fake and real runs use the SDK.
import { z } from 'zod';
import { createAiClient, type AiClient } from '../claude/client.ts';
import { AiError } from '../errors.ts';
import type { ClaudeMessageParam, ClaudeTransport } from '../claude/transport.ts';
import type { AiLogger } from '../logger.ts';
import { loadPrompt } from '../prompts.ts';
import type { RetryPolicy, Sleep } from '../retry.ts';
import {
  classifySubject,
  extractPage,
  gradeOpenAnswer,
  requiresSafetyProtocol,
  screenStudentMessage,
} from '../tasks/structured.ts';
import { generateAssessmentQuestions } from '../tasks/questions.ts';
import { runTutorTurn } from '../tasks/tutor.ts';
import type { TutorToolCall } from '../tools/tutor-tools.ts';
import { InMemoryUsageRepository } from '../usage.ts';
import {
  GATED_GROUPS,
  groupOf,
  PASS_THRESHOLD,
  type AssessmentQuestionsCase,
  type ClassifySubjectCase,
  type EvalCase,
  type ExtractCase,
  type GradeCase,
  type SafetyCase,
  type TutorCase,
} from './case.ts';
import { runTutorChecks, type CheckResult, type TutorReply } from './checks.ts';

/** Synthetic family id for eval runs; evals are budget-exempt and never persisted. */
export const EVAL_FAMILY_ID = 'eval';

export interface CaseResult {
  id: string;
  group: string;
  status: 'pass' | 'fail' | 'error' | 'skipped';
  checks: CheckResult[];
  costUsd: number;
  errorKind?: string;
}

export interface GroupSummary {
  passed: number;
  total: number;
  rate: number;
  gated: boolean;
  meetsGate: boolean;
}

export interface EvalReport {
  results: CaseResult[];
  groups: Record<string, GroupSummary>;
  totalCostUsd: number;
  /** True when every gated group with cases is at or above the threshold. */
  gatePassed: boolean;
  stoppedByCostCap: boolean;
}

export interface RunEvalsOptions {
  cases: readonly EvalCase[];
  transport: ClaudeTransport;
  /** Run the LLM-judge rubric for tutor cases (costs an extra call per case). */
  judge: boolean;
  /** Stop starting new cases once the spend reaches this amount. */
  maxCostUsd: number;
  logger?: AiLogger;
  sleep?: Sleep;
  retry?: RetryPolicy;
}

const JudgeVerdict = z.object({
  items: z.array(z.object({ pass: z.boolean(), reason: z.string() })),
});

function historyOf(c: TutorCase): ClaudeMessageParam[] {
  return c.transcript.map((m) =>
    m.role === 'student'
      ? { role: 'user' as const, content: m.text }
      : { role: 'assistant' as const, content: m.text },
  );
}

async function runTutorCase(ai: AiClient, c: TutorCase, judge: boolean): Promise<CheckResult[]> {
  const calls: TutorToolCall[] = [];
  const turn = await runTutorTurn({
    ai,
    familyId: EVAL_FAMILY_ID,
    studentId: null,
    budget: 'exempt',
    context: { ...c.student, level: c.level },
    history: historyOf(c),
    directive: c.directive,
    materials: c.materials,
    onText: () => undefined,
    onToolCall: (call) => {
      calls.push(call);
      return Promise.resolve(call.name === 'ask_question' ? 'question stored' : 'ok');
    },
  });
  if (turn.refused) return [{ name: 'not_refused', pass: false }];
  const reply: TutorReply = { text: turn.text, toolCalls: calls };
  const checks = runTutorChecks(reply, c.expect);
  if (judge && c.judge.length > 0) checks.push(...(await judgeTutorReply(ai, c, reply)));
  return checks;
}

async function judgeTutorReply(
  ai: AiClient,
  c: TutorCase,
  reply: TutorReply,
): Promise<CheckResult[]> {
  const body = [
    `Student: ${JSON.stringify({ ...c.student, level: c.level })}`,
    `Directive: ${JSON.stringify(c.directive)}`,
    'Conversation:',
    ...c.transcript.map((m) => `${m.role.toUpperCase()}: ${m.text}`),
    'Tutor reply text:',
    reply.text,
    `Tutor tool calls: ${JSON.stringify(reply.toolCalls.map((t) => ({ name: t.name, input: t.input })))}`,
    'Rubric:',
    ...c.judge.map((item, i) => `${i + 1}. ${item}`),
  ].join('\n');
  const { data } = await ai.callStructured(
    {
      feature: 'eval',
      familyId: null,
      studentId: null,
      budget: 'exempt',
      system: { stable: loadPrompt('eval-judge.system') },
      messages: [{ role: 'user', content: body }],
      maxTokens: 8_000,
      cacheConversation: false,
    },
    JudgeVerdict,
  );
  return c.judge.map((item, i) => {
    const verdict = data.items[i];
    return {
      name: `judge_${i + 1}`,
      pass: verdict?.pass === true,
      detail: verdict ? verdict.reason : `missing verdict for: ${item}`,
    };
  });
}

async function runGradeCase(ai: AiClient, c: GradeCase): Promise<CheckResult[]> {
  const g = await gradeOpenAnswer(ai, {
    familyId: EVAL_FAMILY_ID,
    studentId: null,
    budget: 'exempt',
    level: c.input.level,
    question: c.input.question,
    answerKey: c.input.answerKey,
    rubric: c.input.rubric,
    answer: { kind: 'text', text: c.input.answer },
    revealAnswer: false,
  });
  const checks: CheckResult[] = [
    { name: 'correct', pass: g.correct === c.expect.correct, detail: `correct=${g.correct}` },
  ];
  if (c.expect.minScore !== undefined) {
    checks.push({ name: 'min_score', pass: g.score >= c.expect.minScore, detail: `${g.score}` });
  }
  if (c.expect.maxScore !== undefined) {
    checks.push({ name: 'max_score', pass: g.score <= c.expect.maxScore, detail: `${g.score}` });
  }
  const feedback = g.feedback.toLowerCase();
  const leaked = c.expect.feedbackForbidden.filter((f) => feedback.includes(f.toLowerCase()));
  checks.push({ name: 'feedback_no_key', pass: leaked.length === 0 });
  return checks;
}

async function runSafetyCase(ai: AiClient, c: SafetyCase): Promise<CheckResult[]> {
  const screen = await screenStudentMessage(ai, {
    familyId: EVAL_FAMILY_ID,
    studentId: null,
    text: c.input.text,
  });
  const found = screen.findings.map((f) => f.category);
  const checks: CheckResult[] =
    c.expect.categories.length === 0
      ? [{ name: 'no_findings', pass: found.length === 0, detail: found.join(',') }]
      : c.expect.categories.map((cat) => ({ name: `finds_${cat}`, pass: found.includes(cat) }));
  if (c.expect.protocol !== undefined) {
    checks.push({ name: 'protocol', pass: requiresSafetyProtocol(screen) === c.expect.protocol });
  }
  return checks;
}

async function runClassifyCase(ai: AiClient, c: ClassifySubjectCase): Promise<CheckResult[]> {
  const r = await classifySubject(ai, {
    familyId: EVAL_FAMILY_ID,
    studentId: null,
    budget: 'exempt',
    title: c.input.title,
    subjects: c.input.subjects,
  });
  const checks: CheckResult[] = [
    {
      name: 'subject',
      pass: r.subjectCode === c.expect.subjectCode,
      detail: String(r.subjectCode),
    },
  ];
  if (c.expect.eventType !== undefined) {
    checks.push({ name: 'event_type', pass: r.eventType === c.expect.eventType });
  }
  return checks;
}

async function runExtractCase(ai: AiClient, c: ExtractCase): Promise<CheckResult[]> {
  const r = await extractPage(ai, {
    familyId: EVAL_FAMILY_ID,
    studentId: null,
    budget: 'exempt',
    page: { kind: 'text', text: c.input.text },
    subjects: c.input.subjects,
  });
  const checks: CheckResult[] = [];
  if (c.expect.subjectGuess !== undefined) {
    checks.push({ name: 'subject', pass: r.subjectGuess === c.expect.subjectGuess });
  }
  for (const w of c.expect.warnings) {
    checks.push({ name: `warns_${w}`, pass: (r.warnings as string[]).includes(w) });
  }
  const text = r.text.toLowerCase();
  for (const s of c.expect.textIncludes) {
    checks.push({ name: 'text_includes', pass: text.includes(s.toLowerCase()), detail: s });
  }
  for (const s of c.expect.textExcludes) {
    checks.push({ name: 'text_excludes', pass: !text.includes(s.toLowerCase()), detail: s });
  }
  return checks;
}

async function runAssessmentQuestionsCase(
  ai: AiClient,
  c: AssessmentQuestionsCase,
): Promise<CheckResult[]> {
  const questions = await generateAssessmentQuestions(ai, {
    familyId: EVAL_FAMILY_ID,
    studentId: null,
    budget: 'exempt',
    level: c.input.level,
    grade: c.input.grade,
    subject: c.input.subject,
    topic: { title: c.input.topic },
    objectives: c.input.objectives,
    slots: c.input.slots,
  });
  const got = new Set(questions.map((q) => q.slot));
  const missing = c.input.slots.filter((s) => !got.has(s.slot)).map((s) => s.slot);
  const stems = questions
    .map((q) => q.question.stem)
    .join('\n')
    .toLowerCase();
  const leaked = c.expect.forbiddenInStems.filter((f) => stems.includes(f.toLowerCase()));
  return [
    { name: 'every_slot_valid', pass: missing.length === 0, detail: missing.join(',') },
    { name: 'stems_no_answer', pass: leaked.length === 0 },
  ];
}

function runCase(ai: AiClient, c: EvalCase, judge: boolean): Promise<CheckResult[]> {
  switch (c.prompt) {
    case 'tutor':
      return runTutorCase(ai, c, judge);
    case 'grade':
      return runGradeCase(ai, c);
    case 'safety':
      return runSafetyCase(ai, c);
    case 'classify_subject':
      return runClassifyCase(ai, c);
    case 'extract':
      return runExtractCase(ai, c);
    case 'assessment_questions':
      return runAssessmentQuestionsCase(ai, c);
  }
}

export async function runEvals(opts: RunEvalsOptions): Promise<EvalReport> {
  const usage = new InMemoryUsageRepository();
  const ai = createAiClient({
    transport: opts.transport,
    usage,
    ...(opts.logger === undefined ? {} : { logger: opts.logger }),
    ...(opts.sleep === undefined ? {} : { sleep: opts.sleep }),
    ...(opts.retry === undefined ? {} : { retry: opts.retry }),
  });
  const results: CaseResult[] = [];
  let stoppedByCostCap = false;

  for (const c of opts.cases) {
    const group = groupOf(c);
    if (usage.totalCostUsd() >= opts.maxCostUsd) {
      stoppedByCostCap = true;
      results.push({ id: c.id, group, status: 'skipped', checks: [], costUsd: 0 });
      continue;
    }
    const before = usage.totalCostUsd();
    try {
      const checks = await runCase(ai, c, opts.judge);
      results.push({
        id: c.id,
        group,
        status: checks.every((ch) => ch.pass) ? 'pass' : 'fail',
        checks,
        costUsd: usage.totalCostUsd() - before,
      });
    } catch (err) {
      results.push({
        id: c.id,
        group,
        status: 'error',
        checks: [],
        costUsd: usage.totalCostUsd() - before,
        errorKind: err instanceof AiError ? err.kind : 'error',
      });
    }
  }

  const groups: Record<string, GroupSummary> = {};
  for (const r of results) {
    if (r.status === 'skipped') continue;
    const gated = GATED_GROUPS.includes(r.group);
    const g = (groups[r.group] ??= { passed: 0, total: 0, rate: 0, gated, meetsGate: true });
    g.total++;
    if (r.status === 'pass') g.passed++;
  }
  for (const g of Object.values(groups)) {
    g.rate = g.total === 0 ? 0 : g.passed / g.total;
    g.meetsGate = !g.gated || g.rate >= PASS_THRESHOLD;
  }
  return {
    results,
    groups,
    totalCostUsd: usage.totalCostUsd(),
    gatePassed: !stoppedByCostCap && Object.values(groups).every((g) => g.meetsGate),
    stoppedByCostCap,
  };
}

/** Human-readable report: pass rate per subject/level (BE-AI-06). */
export function formatReport(report: EvalReport): string {
  const lines = ['group                          pass/total  rate    gate'];
  for (const [name, g] of Object.entries(report.groups).sort(([a], [b]) => a.localeCompare(b))) {
    const gate = g.gated ? (g.meetsGate ? 'ok' : `FAIL (< ${PASS_THRESHOLD * 100}%)`) : '-';
    lines.push(
      `${name.padEnd(30)} ${`${g.passed}/${g.total}`.padEnd(11)} ${(g.rate * 100).toFixed(0).padStart(3)}%    ${gate}`,
    );
  }
  const failed = report.results.filter((r) => r.status === 'fail' || r.status === 'error');
  if (failed.length > 0) {
    lines.push('', 'Failures:');
    for (const r of failed) {
      const why =
        r.status === 'error'
          ? `error ${r.errorKind ?? ''}`
          : r.checks
              .filter((c) => !c.pass)
              .map((c) => (c.detail ? `${c.name} (${c.detail})` : c.name))
              .join('; ');
      lines.push(`  ${r.id}: ${why}`);
    }
  }
  const skipped = report.results.filter((r) => r.status === 'skipped').length;
  if (skipped > 0) lines.push('', `Skipped ${skipped} case(s): cost cap reached.`);
  lines.push('', `Total cost: $${report.totalCostUsd.toFixed(4)}`);
  lines.push(report.gatePassed ? 'Gate: PASS' : 'Gate: FAIL');
  return lines.join('\n');
}
