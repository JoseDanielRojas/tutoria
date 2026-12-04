// Scripted Claude transport for tutoring tests: routes each request by task (tutor stream, safety
// screen, grader, summary) so parallel calls stay deterministic. Never touches the network.
import {
  loadPrompt,
  type ClaudeRequest,
  type ClaudeTransport,
  type TransportOptions,
} from '@tutoria/ai';
import { fakeMessage, textBlock, toolUseBlock } from '@tutoria/ai/testing';
import type { ClaudeMessage } from '@tutoria/ai';

export type AiTask = 'tutor' | 'safety' | 'grade' | 'summarize' | 'other';

type Step = ClaudeMessage | { throws: unknown };

export class TutorTestTransport implements ClaudeTransport {
  readonly calls: Array<{ task: AiTask; request: ClaudeRequest }> = [];
  private readonly queues = new Map<AiTask, Step[]>();

  push(task: AiTask, ...steps: Step[]): this {
    this.queues.set(task, [...(this.queues.get(task) ?? []), ...steps]);
    return this;
  }

  callsOf(task: AiTask): ClaudeRequest[] {
    return this.calls.filter((c) => c.task === task).map((c) => c.request);
  }

  private taskOf(request: ClaudeRequest): AiTask {
    if (request.tools && request.tools.length > 0) return 'tutor';
    const system = Array.isArray(request.system) ? request.system[0]?.text : request.system;
    if (system === loadPrompt('safety.system')) return 'safety';
    if (system === loadPrompt('grade.system')) return 'grade';
    if (system === loadPrompt('summarize.system')) return 'summarize';
    return 'other';
  }

  private next(request: ClaudeRequest): ClaudeMessage {
    const task = this.taskOf(request);
    this.calls.push({ task, request });
    const step = this.queues.get(task)?.shift();
    if (step === undefined) {
      // Unscripted safety screens find nothing; anything else is a test bug.
      if (task === 'safety') return structured({ findings: [] });
      throw new Error(`TutorTestTransport: no scripted ${task} response`);
    }
    if ('throws' in step) throw step.throws;
    return step;
  }

  create(request: ClaudeRequest, _options: TransportOptions): Promise<ClaudeMessage> {
    try {
      return Promise.resolve(this.next(request));
    } catch (err) {
      return Promise.reject(err instanceof Error ? err : new Error('fake failure'));
    }
  }

  stream(
    request: ClaudeRequest,
    options: TransportOptions & { onText: (delta: string) => void },
  ): Promise<ClaudeMessage> {
    let message: ClaudeMessage;
    try {
      message = this.next(request);
    } catch (err) {
      return Promise.reject(err instanceof Error ? err : new Error('fake failure'));
    }
    for (const block of message.content) {
      if (block.type !== 'text') continue;
      for (let i = 0; i < block.text.length; i += 12) options.onText(block.text.slice(i, i + 12));
    }
    return Promise.resolve(message);
  }
}

/** Structured-output response (safety, grade, summary). */
export function structured(value: unknown): ClaudeMessage {
  return fakeMessage({
    content: [textBlock(JSON.stringify(value))],
    inputTokens: 100,
    outputTokens: 20,
  });
}

let toolSeq = 0;

/** A tutor message: text, then tool calls in order. */
export function tutorReply(
  text: string,
  tools: Array<{ name: string; input: unknown }> = [],
): ClaudeMessage {
  return fakeMessage({
    content: [
      ...(text === '' ? [] : [textBlock(text)]),
      ...tools.map((t) => toolUseBlock(`toolu_${++toolSeq}`, t.name, t.input)),
    ],
    inputTokens: 2000,
    outputTokens: 150,
  });
}

export const ask = (input: Record<string, unknown>) => ({ name: 'ask_question', input });
