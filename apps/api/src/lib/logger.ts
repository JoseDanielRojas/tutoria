import { pino, type DestinationStream, type Logger, type LoggerOptions } from 'pino';

// Privacy (CLAUDE.md, BE-X-06): logs carry ids only. Never log request/response bodies,
// student messages, extracted text, photos, emails or names. These paths are redacted
// as a safety net; the real rule is to not pass them to the logger at all.
export const REDACT_PATHS = [
  'body',
  '*.body',
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
  'text',
  '*.text',
  'email',
  '*.email',
  'name',
  '*.name',
  'display_name',
  '*.display_name',
  'displayName',
  '*.displayName',
  'pin',
  '*.pin',
  'password',
  '*.password',
  'token',
  '*.token',
];

export function createLogger(options: LoggerOptions = {}, destination?: DestinationStream): Logger {
  const merged: LoggerOptions = {
    base: { service: 'tutoria-api' },
    ...options,
    // Redaction is not overridable.
    redact: { paths: REDACT_PATHS, remove: true },
  };
  return destination ? pino(merged, destination) : pino(merged);
}

/**
 * Error name and stack frames only. The message (and the first stack line, which repeats it)
 * is dropped because messages of unknown errors may contain user data.
 */
export function safeErrorFields(err: unknown): { errName: string; stack?: string } {
  if (!(err instanceof Error)) return { errName: typeof err };
  const frames = err.stack?.split('\n').slice(1).join('\n');
  return frames ? { errName: err.name, stack: frames } : { errName: err.name };
}

export type { Logger };
