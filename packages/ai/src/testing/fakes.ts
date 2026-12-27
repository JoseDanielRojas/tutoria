// Test doubles for packages/ai and its callers. Never touch the network.
import type {
  ClaudeContentBlock,
  ClaudeMessage,
  ClaudeRequest,
  ClaudeTransport,
  TransportOptions,
} from '../claude/transport.ts';
import type { AiLogEvent, AiLogFields, AiLogger } from '../logger.ts';
import { MODELS } from '../models.ts';
import type { EmbeddingRequest, EmbeddingResponse, EmbeddingsTransport } from '../voyage/client.ts';

export function textBlock(text: string): ClaudeContentBlock {
  return { type: 'text', text, citations: null };
}

export function toolUseBlock(id: string, name: string, input: unknown): ClaudeContentBlock {
  return { type: 'tool_use', id, name, input };
}

export interface FakeMessageOptions {
  id?: string;
  model?: string;
  content?: ClaudeContentBlock[];
  stopReason?: ClaudeMessage['stop_reason'];
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  iterations?: ClaudeMessage['usage']['iterations'];
}

let seq = 0;

export function fakeMessage(opts: FakeMessageOptions = {}): ClaudeMessage {
  const content = opts.content ?? [textBlock('ok')];
  return {
    id: opts.id ?? `msg_fake_${++seq}`,
    type: 'message',
    role: 'assistant',
    model: opts.model ?? MODELS.TUTOR.id,
    content,
    container: null,
    context_management: null,
    diagnostics: null,
    stop_details: null,
    stop_reason:
      opts.stopReason ?? (content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn'),
    stop_sequence: null,
    usage: {
      cache_creation: null,
      cache_creation_input_tokens: opts.cacheWriteTokens ?? 0,
      cache_read_input_tokens: opts.cacheReadTokens ?? 0,
      fallback_credit: null,
      inference_geo: null,
      input_tokens: opts.inputTokens ?? 1000,
      iterations: opts.iterations ?? null,
      output_tokens: opts.outputTokens ?? 200,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: 'standard',
      speed: 'standard',
    },
  };
}

/** One scripted step: a message to return or an error to throw. */
export type FakeStep =
  ClaudeMessage | { throws: unknown } | ((req: ClaudeRequest) => ClaudeMessage);

export interface FakeCall {
  request: ClaudeRequest;
  options: TransportOptions;
  streamed: boolean;
}

/**
 * Scripted transport. `stream` emits each text block of the scripted message as deltas
 * (split by `streamChunk` characters) before resolving.
 */
export class FakeClaudeTransport implements ClaudeTransport {
  readonly calls: FakeCall[] = [];
  private readonly steps: FakeStep[];
  /** When set, streaming throws this after emitting the first delta (mid-stream failure). */
  failMidStreamWith: unknown;

  constructor(
    steps: FakeStep[] = [],
    private readonly streamChunk = 8,
  ) {
    this.steps = [...steps];
  }

  push(...steps: FakeStep[]): void {
    this.steps.push(...steps);
  }

  private next(request: ClaudeRequest): ClaudeMessage {
    const step = this.steps.shift();
    if (step === undefined) throw new Error('FakeClaudeTransport: no scripted response left');
    if (typeof step === 'function') return step(request);
    if ('throws' in step) throw step.throws;
    return step;
  }

  create(request: ClaudeRequest, options: TransportOptions): Promise<ClaudeMessage> {
    this.calls.push({ request, options, streamed: false });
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
    this.calls.push({ request, options, streamed: true });
    let message: ClaudeMessage;
    try {
      message = this.next(request);
    } catch (err) {
      return Promise.reject(err instanceof Error ? err : new Error('fake failure'));
    }
    for (const block of message.content) {
      if (block.type !== 'text') continue;
      for (let i = 0; i < block.text.length; i += this.streamChunk) {
        options.onText(block.text.slice(i, i + this.streamChunk));
        if (this.failMidStreamWith !== undefined) {
          const err: unknown = this.failMidStreamWith;
          this.failMidStreamWith = undefined;
          return Promise.reject(err instanceof Error ? err : new Error('fake failure'));
        }
      }
    }
    return Promise.resolve(message);
  }
}

export class FakeEmbeddingsTransport implements EmbeddingsTransport {
  readonly calls: EmbeddingRequest[] = [];
  private readonly failures: unknown[];

  constructor(failures: unknown[] = []) {
    this.failures = [...failures];
  }

  embed(request: EmbeddingRequest): Promise<EmbeddingResponse> {
    this.calls.push(request);
    const failure = this.failures.shift();
    if (failure !== undefined) {
      return Promise.reject(failure instanceof Error ? failure : new Error('fake failure'));
    }
    return Promise.resolve({
      embeddings: request.input.map(() => new Array<number>(request.outputDimension).fill(0.01)),
      totalTokens: request.input.reduce((n, t) => n + Math.ceil(t.length / 4), 0),
    });
  }
}

export interface LogEntry {
  level: 'info' | 'warn' | 'error';
  fields: AiLogFields;
  msg: AiLogEvent;
}

/** Logger that records every call (for asserting on what would reach the logs). */
export class CapturingLogger implements AiLogger {
  readonly entries: LogEntry[] = [];
  info(fields: AiLogFields, msg: AiLogEvent): void {
    this.entries.push({ level: 'info', fields, msg });
  }
  warn(fields: AiLogFields, msg: AiLogEvent): void {
    this.entries.push({ level: 'warn', fields, msg });
  }
  error(fields: AiLogFields, msg: AiLogEvent): void {
    this.entries.push({ level: 'error', fields, msg });
  }
  serialized(): string {
    return JSON.stringify(this.entries);
  }
}

export const noSleep = (): Promise<void> => Promise.resolve();
