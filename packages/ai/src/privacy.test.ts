// CLAUDE.md privacy rules / BE-X-06: packages/ai must never log student content.
import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { createAiClient } from './claude/client.ts';
import { AiError } from './errors.ts';
import { runTutorTurn } from './tasks/tutor.ts';
import { gradeOpenAnswer, screenStudentMessage, summarizeSession } from './tasks/structured.ts';
import {
  CapturingLogger,
  FakeClaudeTransport,
  FakeEmbeddingsTransport,
  fakeMessage,
  noSleep,
  textBlock,
  toolUseBlock,
} from './testing/fakes.ts';
import { InMemoryUsageRepository } from './usage.ts';
import { createEmbedder } from './voyage/client.ts';

const SECRET = 'Me llamo Valentina Rojas y vivo en Barrio Escalante 123';
const MODEL_SECRET = 'RESPUESTA_DEL_MODELO_PRIVADA';
const FAMILY = 'fam-privacy';

function setup(steps: ConstructorParameters<typeof FakeClaudeTransport>[0]) {
  const transport = new FakeClaudeTransport(steps);
  const usage = new InMemoryUsageRepository({ [FAMILY]: 20 });
  const logger = new CapturingLogger();
  const ai = createAiClient({ transport, usage, logger, sleep: noSleep });
  return { ai, logger, usage, transport };
}

describe('BE-X-06 no student content in logs', () => {
  it('BE-X-06 tutor turns log ids and numbers only, including retries and invalid tool calls', async () => {
    const { ai, logger } = setup([
      { throws: new Anthropic.RateLimitError(429, undefined, SECRET, new Headers()) },
      fakeMessage({
        content: [
          textBlock(MODEL_SECRET),
          toolUseBlock('t1', 'flag_safety', {
            category: 'personal_data',
            severity: 'low',
            excerpt: SECRET,
          }),
          toolUseBlock('t2', 'ask_question', { stem: SECRET }),
        ],
      }),
      fakeMessage({ content: [textBlock(MODEL_SECRET)] }),
    ]);
    await runTutorTurn({
      ai,
      familyId: FAMILY,
      studentId: 'stu',
      context: {
        firstName: 'Valentina',
        grade: 5,
        level: 'primary',
        subjectName: 'Español',
        topicTitle: 'Sustantivos',
        interests: [],
        preferences: [],
        previousSummaries: [],
        misconceptions: [],
      },
      history: [{ role: 'user', content: SECRET }],
      directive: {
        objectiveId: 'o',
        objectiveTitle: 'Sustantivos',
        step: 'explain',
        approach: null,
        hintLevel: 0,
        produce: 'explanation',
        questionType: null,
        difficulty: null,
        grading: null,
        sessionStart: true,
        notes: [],
      },
      materials: [{ page: 3, materialPageId: null, text: SECRET }],
      onText: () => undefined,
      onToolCall: () => Promise.resolve('ok'),
    });
    const logs = logger.serialized();
    expect(logger.entries.length).toBeGreaterThan(0);
    expect(logs).not.toContain('Valentina');
    expect(logs).not.toContain('Escalante');
    expect(logs).not.toContain(MODEL_SECRET);
  });

  it('BE-X-06 failures, refusals and invalid outputs do not leak content into logs or errors', async () => {
    const { ai, logger } = setup([
      fakeMessage({ content: [textBlock(`{"findings": "${MODEL_SECRET}"}`)] }),
      fakeMessage({ stopReason: 'refusal', content: [textBlock(MODEL_SECRET)] }),
      { throws: new Anthropic.BadRequestError(400, { message: SECRET }, SECRET, new Headers()) },
    ]);
    const errors: unknown[] = [];
    await screenStudentMessage(ai, { familyId: FAMILY, studentId: 's', text: SECRET }).catch(
      (e: unknown) => errors.push(e),
    );
    await gradeOpenAnswer(ai, {
      familyId: FAMILY,
      studentId: 's',
      level: 'primary',
      question: { type: 'open_answer', stem: SECRET },
      answerKey: { modelAnswer: SECRET },
      rubric: null,
      answer: { kind: 'text', text: SECRET },
      revealAnswer: false,
    }).catch((e: unknown) => errors.push(e));
    await summarizeSession(ai, {
      familyId: FAMILY,
      studentId: 's',
      transcript: [{ role: 'student', text: SECRET }],
    }).catch((e: unknown) => errors.push(e));

    expect(errors).toHaveLength(3);
    for (const e of errors) {
      expect(e).toBeInstanceOf(AiError);
      const err = e as AiError;
      expect(err.message).not.toContain('Valentina');
      expect(err.message).not.toContain(MODEL_SECRET);
      expect(err.cause).toBeUndefined();
    }
    const logs = logger.serialized();
    expect(logs).not.toContain('Valentina');
    expect(logs).not.toContain(MODEL_SECRET);
  });

  it('BE-X-06 embeddings log ids and token counts only', async () => {
    const logger = new CapturingLogger();
    const embedder = createEmbedder({
      transport: new FakeEmbeddingsTransport([new Error(SECRET)]),
      usage: new InMemoryUsageRepository(),
      logger,
      sleep: noSleep,
    });
    await embedder
      .embed({ familyId: FAMILY, studentId: null, texts: [SECRET], inputType: 'document' })
      .catch(() => undefined);
    expect(logger.serialized()).not.toContain('Valentina');
  });
});
