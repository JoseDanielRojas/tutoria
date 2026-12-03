// Fake Claude transport for API integration tests: routes by system prompt and never calls the
// network (CLAUDE.md: tests never call paid APIs). Question generation returns answerable
// questions with known keys; grading marks an answer wrong when it contains `MAL`.
import type { ClaudeMessage, ClaudeRequest, ClaudeTransport } from '@tutoria/ai';
import { fakeMessage, textBlock } from '@tutoria/ai/testing';
import { z } from 'zod';

/** Markers placed only in server-side key fields: they must never reach a client early. */
export const SECRET_MARKERS = ['RESPUESTA_SECRETA', 'RUBRICA_SECRETA', 'EXPLICACION_SECRETA'];

const Slot = z.object({
  slot: z.number(),
  objectiveId: z.string(),
  type: z.string(),
  difficulty: z.number(),
  similarTo: z.string().optional(),
});
const Request = z.object({ slots: z.array(Slot) });

function questionFor(s: z.infer<typeof Slot>): Record<string, unknown> {
  const base = {
    slot: s.slot,
    objectiveId: s.objectiveId,
    type: s.type,
    difficulty: s.difficulty,
    explanation: `EXPLICACION_SECRETA ${s.slot}`,
  };
  switch (s.type) {
    case 'single_choice':
      return {
        ...base,
        stem: `Pregunta ${s.slot}: ¿cuál es igual a 1/2?`,
        options: [
          { id: 'a', text: '1/3' },
          { id: 'b', text: '2/4' },
          { id: 'c', text: '3/4' },
        ],
        answer_key: { correctOptionIds: ['b'] },
      };
    case 'multiple_choice':
      return {
        ...base,
        stem: `Pregunta ${s.slot}: marcá las equivalentes a 1/2`,
        options: [
          { id: 'a', text: '2/4' },
          { id: 'b', text: '1/3' },
          { id: 'c', text: '3/6' },
          { id: 'd', text: '2/3' },
        ],
        answer_key: { correctOptionIds: ['a', 'c'] },
      };
    case 'true_false_justify':
      return {
        ...base,
        stem: `Pregunta ${s.slot}: 2/4 es igual a 1/2`,
        answer_key: { trueFalse: true },
        rubric: 'RUBRICA_SECRETA',
      };
    case 'fill_blanks':
      return {
        ...base,
        stem: `Pregunta ${s.slot}: el ___ de 1/2 es ___`,
        blanks: 2,
        answer_key: { blanks: ['numerador', 'uno'] },
      };
    case 'ordering':
      return {
        ...base,
        stem: `Pregunta ${s.slot}: ordená de menor a mayor`,
        items: [
          { id: 'i3', text: '3/4' },
          { id: 'i1', text: '1/4' },
          { id: 'i2', text: '2/4' },
        ],
        answer_key: { order: ['i1', 'i2', 'i3'] },
      };
    case 'matching':
      return {
        ...base,
        stem: `Pregunta ${s.slot}: relacioná`,
        items: [
          { id: 'l1', text: '1/2' },
          { id: 'l2', text: '1/4' },
        ],
        matchTargets: [
          { id: 'r1', text: '0,25' },
          { id: 'r2', text: '0,5' },
        ],
        answer_key: {
          pairs: [
            { left: 'l1', right: 'r2' },
            { left: 'l2', right: 'r1' },
          ],
        },
      };
    case 'short_answer':
      return {
        ...base,
        stem: `Pregunta ${s.slot}: calculá 3/4 + 1/8`,
        answer_key: { value: '7/8', modelAnswer: 'RESPUESTA_SECRETA' },
        // Handwritten work allowed (photo answers in tests).
        allowPhoto: true,
      };
    case 'math_procedure':
      return {
        ...base,
        stem: `Pregunta ${s.slot}: resolvé 3/4 + 1/8 paso a paso`,
        answer_key: { value: '7/8', modelAnswer: 'RESPUESTA_SECRETA 6/8 + 1/8 = 7/8' },
        rubric: 'RUBRICA_SECRETA',
        allowPhoto: true,
      };
    default:
      return {
        ...base,
        stem: `Pregunta ${s.slot}: explicá qué es una fracción equivalente`,
        answer_key: { modelAnswer: 'RESPUESTA_SECRETA' },
        rubric: 'RUBRICA_SECRETA',
        allowPhoto: s.type === 'photo_answer',
      };
  }
}

function textOf(req: ClaudeRequest): string {
  return req.messages
    .flatMap((m) =>
      typeof m.content === 'string'
        ? [m.content]
        : (m.content ?? []).flatMap((b) => (b.type === 'text' ? [b.text] : [])),
    )
    .join('\n');
}

function systemOf(req: ClaudeRequest): string {
  const sys = req.system;
  if (typeof sys === 'string') return sys;
  return (sys ?? []).map((b) => b.text).join('\n');
}

function json(value: unknown): ClaudeMessage {
  return fakeMessage({ content: [textBlock(JSON.stringify(value))] });
}

export interface FakeAiOptions {
  /** Drop generated questions for these slot indexes (incomplete generation). */
  dropSlots?: number[];
}

export class FakeTutoriaAi implements ClaudeTransport {
  readonly requests: ClaudeRequest[] = [];
  options: FakeAiOptions = {};

  private respond(req: ClaudeRequest): ClaudeMessage {
    this.requests.push(req);
    const system = systemOf(req);
    const text = textOf(req);
    if (system.startsWith('# Assessment questions')) {
      const match = /<request>\n([\s\S]*)\n<\/request>/.exec(text);
      const parsed = Request.parse(JSON.parse(match?.[1] ?? '{}'));
      const drop = new Set(this.options.dropSlots ?? []);
      return json({
        questions: parsed.slots.filter((s) => !drop.has(s.slot)).map(questionFor),
      });
    }
    if (system.startsWith('# Answer grading')) {
      const wrong = text.includes('MAL');
      return json({
        score: wrong ? 0.2 : 1,
        correct: !wrong,
        feedback: wrong ? 'Revisá el denominador común.' : '¡Muy bien razonado!',
        steps: [],
        misconceptionTags: wrong ? ['suma_denominadores'] : [],
        computedValues: wrong ? ['3/4 + 1/8 = 4/12'] : [],
      });
    }
    throw new Error('FakeTutoriaAi: unexpected prompt');
  }

  create(request: ClaudeRequest): Promise<ClaudeMessage> {
    try {
      return Promise.resolve(this.respond(request));
    } catch (err) {
      return Promise.reject(err instanceof Error ? err : new Error('fake failure'));
    }
  }

  stream(request: ClaudeRequest): Promise<ClaudeMessage> {
    return this.create(request);
  }

  countBySystem(prefix: string): number {
    return this.requests.filter((r) => systemOf(r).startsWith(prefix)).length;
  }
}
