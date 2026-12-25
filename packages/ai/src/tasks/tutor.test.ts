import { describe, expect, it, vi } from 'vitest';
import { createAiClient } from '../claude/client.ts';
import {
  CapturingLogger,
  FakeClaudeTransport,
  fakeMessage,
  noSleep,
  textBlock,
  toolUseBlock,
} from '../testing/fakes.ts';
import type { TutorToolCall } from '../tools/tutor-tools.ts';
import { interestLabels } from '../interests.ts';
import { InMemoryUsageRepository } from '../usage.ts';
import { runTutorTurn, type StudentContext, type TutorDirective } from './tutor.ts';

const FAMILY = 'fam-1';
const STUDENT = 'stu-1';

const context: StudentContext = {
  firstName: 'Sofi',
  grade: 4,
  level: 'primary',
  subjectName: 'Matemáticas',
  topicTitle: 'Fracciones equivalentes',
  interests: interestLabels(['soccer']),
  interestOther: 'volcanes',
  preferences: [],
  previousSummaries: ['Repasó fracciones propias.'],
  misconceptions: [],
};

const directive: TutorDirective = {
  objectiveId: 'obj-1',
  objectiveTitle: 'Reconocer fracciones equivalentes',
  step: 'verify',
  approach: null,
  hintLevel: 0,
  produce: 'question',
  questionType: 'single_choice',
  difficulty: 1,
  grading: null,
  sessionStart: false,
  notes: [],
};

const validQuestion = {
  type: 'single_choice',
  stem: '¿Cuál es equivalente a 1/2?',
  options: [
    { id: 'a', text: '2/4' },
    { id: 'b', text: '1/3' },
  ],
  answer_key: { correctOptionIds: ['a'] },
  difficulty: 1,
};

function setup(steps: ConstructorParameters<typeof FakeClaudeTransport>[0]) {
  const transport = new FakeClaudeTransport(steps);
  const usage = new InMemoryUsageRepository({ [FAMILY]: 20 });
  const logger = new CapturingLogger();
  const ai = createAiClient({ transport, usage, logger, sleep: noSleep });
  return { transport, usage, logger, ai };
}

function baseInput(ai: ReturnType<typeof setup>['ai']) {
  return {
    ai,
    familyId: FAMILY,
    studentId: STUDENT,
    context,
    history: [{ role: 'user' as const, content: 'Ya entendí, creo.' }],
    directive,
    materials: [
      { page: 45, materialPageId: 'mp-45', text: 'Dos fracciones son equivalentes si...' },
    ],
  };
}

describe('§6.5 BE-AI-02 runTutorTurn', () => {
  it('§6.5 streams text, executes a valid question tool and ends the turn without another call', async () => {
    const { ai, transport, usage } = setup([
      fakeMessage({
        content: [
          textBlock('¡Buen trabajo, Sofi! Como dice tu libro en la página 45...'),
          toolUseBlock('tu_1', 'ask_question', validQuestion),
        ],
      }),
    ]);
    const deltas: string[] = [];
    const onToolCall = vi.fn((_call: TutorToolCall) => Promise.resolve('question stored'));
    const res = await runTutorTurn({
      ...baseInput(ai),
      onText: (d) => deltas.push(d),
      onToolCall,
    });
    expect(deltas.join('')).toContain('página 45');
    expect(onToolCall).toHaveBeenCalledTimes(1);
    expect(res.toolCalls.map((c) => c.name)).toEqual(['ask_question']);
    expect(res.iterations).toBe(1);
    expect(transport.calls).toHaveLength(1);
    expect(usage.rows).toHaveLength(1);
    // History stays valid: directive, assistant turn, and an answered tool_use.
    expect(res.newMessages.map((m) => m.role)).toEqual(['system', 'assistant', 'user']);
  });

  it('§6.5 sends the cached tutor prompt, student context, tools and the directive last', async () => {
    const { ai, transport } = setup([fakeMessage({ content: [textBlock('Hola')] })]);
    await runTutorTurn({
      ...baseInput(ai),
      onText: () => undefined,
      onToolCall: () => Promise.resolve(''),
    });
    const req = transport.calls[0]?.request;
    expect(req?.tools?.map((t) => ('name' in t ? t.name : ''))).toContain('ask_question');
    const system = req?.system;
    expect(Array.isArray(system) && system.length).toBe(2);
    if (Array.isArray(system)) {
      expect(system[0]?.text).toContain('TutorIA');
      expect(system[0]?.text).toContain('Level style: primary');
      expect(system[0]?.text).not.toContain('Sofi'); // per-student data stays out of the shared prefix
      expect(system[1]?.text).toContain('Name: Sofi');
    }
    const last = req?.messages[req.messages.length - 1];
    expect(last?.role).toBe('system');
    expect(typeof last?.content === 'string' && last.content).toContain('step: verify');
    expect(typeof last?.content === 'string' && last.content).toContain('page 45');
  });

  it('BE-AI-03 returns an error tool_result for invalid input and lets the model retry once', async () => {
    const { ai, transport, logger } = setup([
      fakeMessage({
        content: [toolUseBlock('tu_bad', 'ask_question', { ...validQuestion, difficulty: 9 })],
      }),
      fakeMessage({ content: [toolUseBlock('tu_ok', 'ask_question', validQuestion)] }),
    ]);
    const onToolCall = vi.fn(() => Promise.resolve('stored'));
    const res = await runTutorTurn({ ...baseInput(ai), onText: () => undefined, onToolCall });
    expect(res.invalidToolCalls).toBe(1);
    expect(onToolCall).toHaveBeenCalledTimes(1);
    expect(transport.calls).toHaveLength(2);
    const retryMessages = transport.calls[1]?.request.messages ?? [];
    const toolResult = retryMessages[retryMessages.length - 1];
    expect(JSON.stringify(toolResult)).toContain('"is_error":true');
    expect(logger.entries.map((e) => e.msg)).toContain('ai.tool.invalid_input');
  });

  it('BE-SAF-04 a refused turn runs no tools and leaves no dangling directive', async () => {
    const { ai } = setup([
      fakeMessage({
        stopReason: 'refusal',
        content: [toolUseBlock('tu_1', 'ask_question', validQuestion)],
      }),
    ]);
    const onToolCall = vi.fn(() => Promise.resolve(''));
    const res = await runTutorTurn({ ...baseInput(ai), onText: () => undefined, onToolCall });
    expect(res.refused).toBe(true);
    expect(onToolCall).not.toHaveBeenCalled();
    expect(res.newMessages).toEqual([]);
  });

  it('BE-SAF-04 an empty response leaves no dangling directive', async () => {
    const { ai } = setup([fakeMessage({ content: [] })]);
    const res = await runTutorTurn({
      ...baseInput(ai),
      onText: () => undefined,
      onToolCall: () => Promise.resolve(''),
    });
    expect(res.text).toBe('');
    expect(res.newMessages).toEqual([]);
  });

  it('BE-AI-04 passes the in-progress budget policy through', async () => {
    const { ai, usage } = setup([fakeMessage({ content: [textBlock('Seguimos')] })]);
    usage.setBudget(FAMILY, 0);
    await expect(
      runTutorTurn({
        ...baseInput(ai),
        budget: 'in_progress_session',
        onText: () => undefined,
        onToolCall: () => Promise.resolve(''),
      }),
    ).resolves.toMatchObject({ text: 'Seguimos' });
    await expect(
      runTutorTurn({
        ...baseInput(ai),
        onText: () => undefined,
        onToolCall: () => Promise.resolve(''),
      }),
    ).rejects.toMatchObject({ code: 'AI_BUDGET_EXCEEDED' });
  });
});
