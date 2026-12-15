import Anthropic from '@anthropic-ai/sdk';

export type ClaudeRequest = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type ClaudeMessage = Anthropic.Beta.Messages.BetaMessage;
export type ClaudeMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
export type ClaudeContentBlock = Anthropic.Beta.Messages.BetaContentBlock;
export type ClaudeTool = Anthropic.Beta.Messages.BetaTool;

export interface TransportOptions {
  /** Per-attempt timeout. */
  timeoutMs: number;
  signal?: AbortSignal;
}

/**
 * The seam between packages/ai and the Anthropic API. Production uses `createSdkTransport`;
 * tests inject fakes. Implementations must not retry (callClaude owns retries and metering).
 */
export interface ClaudeTransport {
  create(request: ClaudeRequest, options: TransportOptions): Promise<ClaudeMessage>;
  /** Streams one message, calling `onText` for every text delta; resolves with the full message. */
  stream(
    request: ClaudeRequest,
    options: TransportOptions & { onText: (delta: string) => void },
  ): Promise<ClaudeMessage>;
}

/** Transport backed by the official SDK (`@anthropic-ai/sdk`), beta Messages API. */
export function createSdkTransport(
  opts: { apiKey?: string; baseURL?: string } = {},
): ClaudeTransport {
  const client = new Anthropic({
    ...(opts.apiKey === undefined ? {} : { apiKey: opts.apiKey }),
    ...(opts.baseURL === undefined ? {} : { baseURL: opts.baseURL }),
    // Retries are owned by callClaude so every attempt is visible to metering and logs.
    maxRetries: 0,
    // The SDK logger could print request bodies at debug level; keep it off.
    logLevel: 'off',
  });
  return {
    create(request, options) {
      return client.beta.messages.create(request, requestOptions(options));
    },
    async stream(request, options) {
      const { stream: _ignored, ...body } = request;
      const s = client.beta.messages.stream(body, requestOptions(options));
      s.on('text', (delta) => options.onText(delta));
      return s.finalMessage();
    },
  };
}

function requestOptions(options: TransportOptions): Anthropic.RequestOptions {
  return {
    timeout: options.timeoutMs,
    maxRetries: 0,
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  };
}
