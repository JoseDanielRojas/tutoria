// AI test doubles for jobs: route Claude calls by task, deterministic embeddings. Never touch the
// network (CLAUDE.md: no paid API calls in tests).
import {
  createAiClient,
  createEmbedder,
  EMBEDDINGS,
  type ClaudeMessage,
  type ClaudeRequest,
  type ClaudeTransport,
  type EmbeddingsTransport,
} from '@tutoria/ai';
import { fakeMessage, noSleep, textBlock } from '@tutoria/ai/testing';
import type { JobDeps } from '../jobs/common.ts';
import { dbUsageRepository } from '../modules/ai/privileged/usage-repo.ts';
import type { Harness } from './harness.ts';

export type AiTask = 'extract' | 'tag' | 'other';

function taskOf(request: ClaudeRequest): AiTask {
  const system = JSON.stringify(request.system ?? '');
  if (system.includes('# Material extraction')) return 'extract';
  if (system.includes('# Chunk tagging')) return 'tag';
  return 'other';
}

/** A JSON answer as the structured-output API returns it. */
export function jsonMessage(value: unknown): ClaudeMessage {
  return fakeMessage({ content: [textBlock(JSON.stringify(value))] });
}

export type Responder = (task: AiTask, request: ClaudeRequest) => ClaudeMessage | Error;

export class RoutingClaudeTransport implements ClaudeTransport {
  readonly calls: { task: AiTask; request: ClaudeRequest }[] = [];
  constructor(public respond: Responder) {}

  create(request: ClaudeRequest): Promise<ClaudeMessage> {
    const task = taskOf(request);
    this.calls.push({ task, request });
    const out = this.respond(task, request);
    return out instanceof Error ? Promise.reject(out) : Promise.resolve(out);
  }

  stream(): Promise<ClaudeMessage> {
    return Promise.reject(new Error('stream not scripted'));
  }

  count(task: AiTask): number {
    return this.calls.filter((c) => c.task === task).length;
  }
}

/**
 * One-hot embedding per distinct normalized text (so different titles are orthogonal), unless
 * `aliases` maps a text to another text whose vector it shares.
 */
export class KeyedEmbeddingsTransport implements EmbeddingsTransport {
  readonly calls: string[][] = [];
  private readonly slots = new Map<string, number>();
  failWith: Error | undefined;

  constructor(readonly aliases: Record<string, string> = {}) {}

  embed(request: { input: string[]; outputDimension: number }) {
    this.calls.push(request.input);
    if (this.failWith) return Promise.reject(this.failWith);
    const vectors = request.input.map((text) => {
      const key = (this.aliases[text] ?? text).trim().toLowerCase();
      let slot = this.slots.get(key);
      if (slot === undefined) {
        slot = this.slots.size % request.outputDimension;
        this.slots.set(key, slot);
      }
      const v = new Array<number>(request.outputDimension).fill(0);
      v[slot] = 1;
      return v;
    });
    return Promise.resolve({ embeddings: vectors, totalTokens: request.input.length * 10 });
  }
}

export interface FakeAi {
  claude: RoutingClaudeTransport;
  embeddings: KeyedEmbeddingsTransport;
  deps: JobDeps;
}

/** Job dependencies over the harness DB/Storage/queue with fake AI transports. */
export function fakeJobDeps(
  h: Harness,
  respond: Responder,
  aliases: Record<string, string> = {},
): FakeAi {
  const claude = new RoutingClaudeTransport(respond);
  const embeddings = new KeyedEmbeddingsTransport(aliases);
  const usage = dbUsageRepository(h.db, 'worker');
  const now = () => new Date(h.clock.now);
  return {
    claude,
    embeddings,
    deps: {
      db: h.db,
      logger: h.api.logger,
      storage: h.storage,
      jobs: h.jobs,
      now,
      ai: createAiClient({ transport: claude, usage, sleep: noSleep, now }),
      embedder: createEmbedder({ transport: embeddings, usage, sleep: noSleep, now }),
    },
  };
}

export const EMBEDDING_DIMENSIONS = EMBEDDINGS.dimensions;
