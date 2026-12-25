import { describe, expect, it } from 'vitest';
import { textBlock, toolUseBlock } from '../testing/fakes.ts';
import {
  parseTutorToolCall,
  parseTutorToolCalls,
  splitQuestion,
  TUTOR_TOOLS,
  type AskQuestionInput,
} from './tutor-tools.ts';

const question: AskQuestionInput = {
  type: 'single_choice',
  stem: '¿Cuál fracción es equivalente a $1/2$?',
  options: [
    { id: 'a', text: '$2/4$' },
    { id: 'b', text: '$2/3$' },
  ],
  answer_key: { correctOptionIds: ['a'], modelAnswer: '2/4' },
  rubric: 'Correcta si elige a.',
  difficulty: 1,
};

describe('BE-AI-03 tutor tool definitions (§6.5)', () => {
  it('§6.5 exposes exactly the content tools, never state-transition tools', () => {
    expect(TUTOR_TOOLS.map((t) => t.name)).toEqual([
      'show_whiteboard',
      'ask_question',
      'notify_guardian',
      'flag_safety',
    ]);
    for (const banned of ['marcar_pilar', 'programar_repaso', 'revisar_respuesta']) {
      expect(TUTOR_TOOLS.map((t) => t.name)).not.toContain(banned);
    }
  });

  it('BE-AI-03 tools are strict with closed object schemas', () => {
    for (const tool of TUTOR_TOOLS) {
      expect(tool.strict).toBe(true);
      expect(tool.input_schema.type).toBe('object');
      expect(tool.input_schema['additionalProperties']).toBe(false);
    }
  });

  it('BE-AI-02 tool definitions are deterministic (stable cache prefix)', async () => {
    const again = await import('./tutor-tools.ts');
    expect(JSON.stringify(again.TUTOR_TOOLS)).toBe(JSON.stringify(TUTOR_TOOLS));
  });
});

describe('BE-AI-03 tool-call parsing', () => {
  it('BE-AI-03 accepts a valid ask_question call', () => {
    const res = parseTutorToolCall({ id: 'tu_1', name: 'ask_question', input: question });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.call.name).toBe('ask_question');
  });

  it('BE-AI-03 rejects input that violates constraints the API schema cannot express', () => {
    const res = parseTutorToolCall({
      id: 'tu_1',
      name: 'ask_question',
      input: { ...question, difficulty: 5 },
    });
    expect(res).toEqual({ ok: false, id: 'tu_1', name: 'ask_question', reason: 'invalid_input' });
  });

  it('BE-AI-03 rejects unknown tools', () => {
    expect(parseTutorToolCall({ id: 'x', name: 'marcar_pilar', input: {} })).toMatchObject({
      ok: false,
      reason: 'unknown_tool',
    });
  });

  it('BE-AI-03 validates whiteboard blocks by kind', () => {
    expect(
      parseTutorToolCall({
        id: 'w',
        name: 'show_whiteboard',
        input: {
          blocks: [
            { kind: 'formula', latex: '\\frac{1}{2}' },
            { kind: 'steps', steps: ['a'] },
          ],
        },
      }).ok,
    ).toBe(true);
    expect(
      parseTutorToolCall({
        id: 'w',
        name: 'show_whiteboard',
        input: { blocks: [{ kind: 'video' }] },
      }).ok,
    ).toBe(false);
  });

  it('BE-AI-03 extracts all tool calls of a response in order, ignoring text', () => {
    const results = parseTutorToolCalls([
      textBlock('Mirá este ejemplo.'),
      toolUseBlock('t1', 'show_whiteboard', { blocks: [{ kind: 'markdown', text: 'x' }] }),
      toolUseBlock('t2', 'ask_question', question),
    ]);
    expect(results.map((r) => r.ok && r.call.name)).toEqual(['show_whiteboard', 'ask_question']);
  });

  it('BE-SAF-01 validates flag_safety categories and severities', () => {
    expect(
      parseTutorToolCall({
        id: 's',
        name: 'flag_safety',
        input: { category: 'bullying', severity: 'medium', excerpt: '...' },
      }).ok,
    ).toBe(true);
    expect(
      parseTutorToolCall({
        id: 's',
        name: 'flag_safety',
        input: { category: 'other', severity: 'medium', excerpt: '...' },
      }).ok,
    ).toBe(false);
  });
});

describe('BE-TUT-05 answer keys never reach the client', () => {
  it('BE-TUT-05 DB-12 splitQuestion keeps keys and rubric out of the public body', () => {
    const { body, key } = splitQuestion(question);
    const serialized = JSON.stringify(body);
    for (const field of ['answer_key', 'answerKey', 'rubric', 'correctOptionIds', 'modelAnswer']) {
      expect(serialized).not.toContain(field);
    }
    expect(Object.keys(body).sort()).toEqual(
      ['allowPhoto', 'difficulty', 'options', 'stem', 'type'].sort(),
    );
    expect(key).toEqual({ answerKey: question.answer_key, rubric: question.rubric });
  });

  it('BE-TUT-05 does not leak extra properties smuggled into options', () => {
    const input = {
      ...question,
      options: [{ id: 'a', text: 'x', correct: true } as unknown as { id: string; text: string }],
    };
    expect(JSON.stringify(splitQuestion(input).body)).not.toContain('correct');
  });
});
