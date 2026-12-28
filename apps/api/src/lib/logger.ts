import {
  pino,
  type Bindings,
  type ChildLoggerOptions,
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from 'pino';

// Privacy (CLAUDE.md, BE-X-06): logs carry ids only. Never log request/response bodies,
// student messages, extracted text, photos, emails or names. The redaction below is a safety
// net; the real rule is to not pass content to the logger at all.

/**
 * Keys removed at ANY depth of a log object or child binding. Matching ignores case, `_` and
 * `-`, so `birth_date`, `birthDate` and `Birth-Date` are all caught.
 */
export const REDACTED_KEYS: readonly string[] = [
  // Free text and student content.
  'body',
  'text',
  'message',
  'messages',
  'answer',
  'answers',
  'content',
  'transcript',
  'extractedText',
  'prompt',
  'completion',
  'question',
  // Free-text extra interest typed by a guardian (M01-R05, DB-18).
  'interestOther',
  // Personal data.
  'email',
  'name',
  'firstName',
  'lastName',
  'displayName',
  'nickname',
  'birthDate',
  'dob',
  'phone',
  // Credentials and secrets.
  'pin',
  'password',
  'secret',
  'token',
  'apiKey',
  'authorization',
  'cookie',
  'icalUrl',
];

const normalize = (key: string): string => key.toLowerCase().replace(/[_-]/g, '');

const REDACTED = new Set(REDACTED_KEYS.map(normalize));
// `accessToken`, `client_secret`, `newPassword`, ...
const REDACTED_SUFFIXES = ['token', 'secret', 'password'];

const MAX_DEPTH = 8;

function isRedactedKey(key: string): boolean {
  const k = normalize(key);
  return REDACTED.has(k) || REDACTED_SUFFIXES.some((s) => k.endsWith(s));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/**
 * Returns a copy without redacted keys, walking plain objects and arrays at every depth.
 * Other values (Errors, Dates, ...) are left to pino's serializers. Too-deep or cyclic
 * branches are replaced so nothing unchecked reaches the log.
 */
export function redactDeep(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (Array.isArray(value) || isPlainObject(value)) {
    if (depth >= MAX_DEPTH) return '[Truncated]';
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    const out = Array.isArray(value)
      ? value.map((v) => redactDeep(v, depth + 1, seen))
      : Object.fromEntries(
          Object.entries(value)
            .filter(([k]) => !isRedactedKey(k))
            .map(([k, v]) => [k, redactDeep(v, depth + 1, seen)]),
        );
    seen.delete(value);
    return out;
  }
  return value;
}

function redactRecord(obj: Record<string, unknown>): Record<string, unknown> {
  const out = redactDeep(obj);
  return isPlainObject(out) ? out : {};
}

type ChildFn = (this: Logger, bindings: Bindings, options?: ChildLoggerOptions) => Logger;

export function createLogger(options: LoggerOptions = {}, destination?: DestinationStream): Logger {
  const merged: LoggerOptions = {
    base: { service: 'tutoria-api' },
    ...options,
    // Redaction is not overridable.
    formatters: {
      ...options.formatters,
      bindings: redactRecord,
      log: redactRecord,
    },
  };
  const root = destination ? pino(merged, destination) : pino(merged);
  // pino skips `formatters.bindings` for child loggers, so child bindings are redacted here.
  // Children inherit from their parent, so the wrapper must call pino's own `child` with
  // `this` set to the logger it was called on.
  const pinoChild: unknown = Reflect.get(root, 'child');
  function child(this: Logger, bindings: Bindings, childOptions?: ChildLoggerOptions): Logger {
    return (pinoChild as ChildFn).call(this, redactRecord(bindings), childOptions);
  }
  root.child = child as unknown as Logger['child'];
  return root;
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
