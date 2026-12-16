import {
  studentSessionStore,
  toStudentSession,
  type StudentSession,
  type StudentSessionStore,
} from '@/features/student-mode/student-session';
import { logger, type Logger } from '@/lib/logger';

import { classifyError, type ApiError } from './errors';

/**
 * Who a request speaks for:
 * - `guardian`: the Supabase access token (BE-X-02);
 * - `student`: the student access token from `POST /v1/student-sessions` (BE-AUTH-05);
 * - `none`: no token (student sessions, health).
 */
export type ApiAuth = 'guardian' | 'student' | 'none';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiRequest {
  method: HttpMethod;
  /** From `/v1/...`; ids only, never names or search text outside `query`. */
  path: string;
  auth: ApiAuth;
  /** Sent as the query string. Never logged. */
  query?: Record<string, string>;
  /** Sent as JSON. Never logged. */
  body?: unknown;
  /** Extra headers, such as `X-Device-Id` (BE-AUTH-10). */
  headers?: Record<string, string>;
  /**
   * Read a 2xx response as a stream (SSE, M05-R04) instead of JSON: the result carries the
   * unread body in `stream`. Error responses are still read as the JSON envelope.
   */
  stream?: boolean;
  /** Cancels the request, e.g. when the student leaves the session screen. */
  signal?: AbortSignal;
}

/** The unread body and headers of a streamed response. */
export interface StreamedResponse {
  body: ReadableStream<Uint8Array> | null;
  headers: { get(name: string): string | null };
}

/**
 * `data` is the parsed JSON body (`null` for an empty one); `m1.ts` parses it with the contract.
 * `stream` is set only for a 2xx response to a `stream` request (`data` is then `null`).
 */
export type ApiResult =
  | { ok: true; status: number; data: unknown; stream?: StreamedResponse }
  | { ok: false; error: ApiError };

/** What the client needs from a fetch that can stream (`expo/fetch` on iOS and Android). */
export type StreamFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  body: ReadableStream<Uint8Array> | null;
}>;

/** The guardian's Supabase session, seen from the API client. */
export interface GuardianTokens {
  /** The current access token, or `null` when signed out. */
  accessToken(): Promise<string | null>;
  /** Refreshes the session; the new access token, or `null` when it cannot be refreshed. */
  refresh(): Promise<string | null>;
}

/** Why a session ended, for the app to route: sign-in, the picker or `unlinked` (M01-R14). */
export type SessionEnd =
  | { auth: 'guardian'; reason: 'unauthorized' }
  | { auth: 'student'; reason: 'unauthorized' | 'deviceRevoked' };

export interface ApiClientOptions {
  baseUrl: string;
  guardian: GuardianTokens;
  student?: StudentSessionStore;
  fetch?: typeof fetch;
  /**
   * The fetch for `stream` requests. React Native's global fetch does not stream response
   * bodies, so the app passes `expo/fetch`; defaults to `fetch`.
   */
  streamFetch?: StreamFetch;
  now?: () => Date;
  log?: Logger;
  /**
   * Called for each request whose session could not be recovered, so it can run more than once
   * for one ended session: the handler must be idempotent (route, clear the device secret).
   */
  onSessionEnd?: (end: SessionEnd) => void;
}

export interface ApiClient {
  request(request: ApiRequest): Promise<ApiResult>;
}

/** Refresh a student access token this long before it expires, to spare a 401 round trip. */
const EXPIRY_SKEW_MS = 30_000;

const REFRESH_PATH = '/v1/student-sessions/refresh';

/** What a student refresh gave: a usable session, or why there is none. */
type Refreshed =
  | { kind: 'session'; session: StudentSession }
  | { kind: 'offline' | 'unauthorized' | 'deviceRevoked' };

type Sent =
  | {
      kind: 'response';
      status: number;
      body: unknown;
      retryAfter: string | null;
      stream: StreamedResponse | null;
    }
  | { kind: 'offline' };

/**
 * The M1 API client transport (M01-R20):
 * - one refresh, then the session ends, on `UNAUTHORIZED`;
 * - never a refresh or a sign-out on `PIN_INCORRECT` or any other code;
 * - student refresh is single-flight and the rotated tokens are stored before any retry, because
 *   a reused student refresh token revokes the student's session (BE-AUTH-06, M01-AC14).
 * Bodies, tokens and query strings are never logged; failures log the method, the path without
 * its query, the status and the code (M01-R18).
 */
export function createApiClient({
  baseUrl,
  guardian,
  student = studentSessionStore,
  fetch: send = (input, init) => fetch(input, init),
  streamFetch,
  now = () => new Date(),
  log = logger,
  onSessionEnd,
}: ApiClientOptions): ApiClient {
  const root = baseUrl.replace(/\/+$/, '');
  let studentRefresh: Promise<Refreshed> | null = null;
  let guardianRefresh: Promise<string | null> | null = null;

  async function sendRaw(request: ApiRequest, token: string | null): Promise<Sent> {
    const query = request.query ? `?${new URLSearchParams(request.query).toString()}` : '';
    const headers: Record<string, string> = {
      Accept: request.stream ? 'text/event-stream' : 'application/json',
      ...request.headers,
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (request.body !== undefined) headers['Content-Type'] = 'application/json';
    const url = `${root}${request.path}${query}`;
    const init = {
      method: request.method,
      headers,
      body: request.body === undefined ? undefined : JSON.stringify(request.body),
      signal: request.signal,
    };
    let response: Awaited<ReturnType<StreamFetch>>;
    try {
      response = request.stream ? await (streamFetch ?? send)(url, init) : await send(url, init);
    } catch {
      return { kind: 'offline' };
    }
    const retryAfter = response.headers.get('Retry-After');
    if (request.stream && response.status < 400) {
      return {
        kind: 'response',
        status: response.status,
        body: null,
        retryAfter,
        stream: { body: response.body, headers: response.headers },
      };
    }
    let body: unknown = null;
    try {
      const raw = await response.text();
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = null;
    }
    return { kind: 'response', status: response.status, body, retryAfter, stream: null };
  }

  function errorOf(sent: Sent): ApiError | null {
    if (sent.kind === 'offline') return { kind: 'offline' };
    return sent.status < 400 ? null : classifyError(sent.status, sent.body, sent.retryAfter);
  }

  function finish(request: ApiRequest, sent: Sent): ApiResult {
    const error = errorOf(sent);
    if (!error && sent.kind === 'response') {
      return sent.stream
        ? { ok: true, status: sent.status, data: null, stream: sent.stream }
        : { ok: true, status: sent.status, data: sent.body };
    }
    return fail(request, error ?? { kind: 'offline' }, sent.kind === 'response' ? sent.status : 0);
  }

  function fail(request: ApiRequest, error: ApiError, status = 0): ApiResult {
    log.event('api.error', {
      method: request.method,
      route: request.path,
      status,
      code: error.kind,
    });
    return { ok: false, error };
  }

  // Guardian -----------------------------------------------------------------------------------

  function refreshGuardian(): Promise<string | null> {
    guardianRefresh ??= guardian
      .refresh()
      .catch(() => null)
      .finally(() => {
        guardianRefresh = null;
      });
    return guardianRefresh;
  }

  async function asGuardian(request: ApiRequest): Promise<ApiResult> {
    const token = await guardian.accessToken().catch(() => null);
    let sent = token ? await sendRaw(request, token) : null;
    if (!sent || errorOf(sent)?.kind === 'unauthorized') {
      const fresh = await refreshGuardian();
      if (fresh) sent = await sendRaw(request, fresh);
    }
    if (!sent || errorOf(sent)?.kind === 'unauthorized') {
      onSessionEnd?.({ auth: 'guardian', reason: 'unauthorized' });
      return fail(request, { kind: 'unauthorized' }, 401);
    }
    return finish(request, sent);
  }

  // Student ------------------------------------------------------------------------------------

  function endStudent(request: ApiRequest, reason: 'unauthorized' | 'deviceRevoked') {
    return student
      .clear()
      .catch(() => undefined)
      .then(() => {
        onSessionEnd?.({ auth: 'student', reason });
        return fail(request, { kind: reason }, 401);
      });
  }

  /**
   * Rotates the student tokens once for everyone who saw `seen`. A caller that saw an older
   * session gets the stored one without a second refresh, so a used refresh token is never sent.
   */
  function refreshStudent(seen: StudentSession): Promise<Refreshed> {
    studentRefresh ??= (async (): Promise<Refreshed> => {
      const current = await student.load();
      if (!current) return { kind: 'unauthorized' };
      if (current.refreshToken !== seen.refreshToken) return { kind: 'session', session: current };
      const sent = await sendRaw(
        {
          method: 'POST',
          path: REFRESH_PATH,
          auth: 'none',
          body: { refreshToken: current.refreshToken },
        },
        null,
      );
      const error = errorOf(sent);
      if (error?.kind === 'offline') return { kind: 'offline' };
      const next = !error && sent.kind === 'response' ? toStudentSession(sent.body) : null;
      if (!next)
        return { kind: error?.kind === 'deviceRevoked' ? 'deviceRevoked' : 'unauthorized' };
      // Stored before any request can use it (BE-AUTH-06).
      await student.save(next);
      return { kind: 'session', session: next };
    })().finally(() => {
      studentRefresh = null;
    });
    return studentRefresh;
  }

  const expired = (session: StudentSession) =>
    Date.parse(session.accessTokenExpiresAt) - EXPIRY_SKEW_MS <= now().getTime();

  /** The session to send with, refreshed first when its access token has expired. */
  async function usableSession(): Promise<Refreshed> {
    if (studentRefresh) await studentRefresh;
    const session = await student.load();
    if (!session) return { kind: 'unauthorized' };
    return expired(session) ? refreshStudent(session) : { kind: 'session', session };
  }

  async function asStudent(request: ApiRequest): Promise<ApiResult> {
    let session = await usableSession();
    if (session.kind === 'offline') return fail(request, { kind: 'offline' });
    if (session.kind !== 'session') return endStudent(request, session.kind);

    let sent = await sendRaw(request, session.session.accessToken);
    if (errorOf(sent)?.kind === 'unauthorized') {
      session = await refreshStudent(session.session);
      if (session.kind === 'offline') return fail(request, { kind: 'offline' });
      if (session.kind !== 'session') return endStudent(request, session.kind);
      sent = await sendRaw(request, session.session.accessToken);
    }
    const kind = errorOf(sent)?.kind;
    if (kind === 'unauthorized' || kind === 'deviceRevoked') return endStudent(request, kind);
    return finish(request, sent);
  }

  return {
    request(request) {
      if (request.auth === 'guardian') return asGuardian(request);
      if (request.auth === 'student') return asStudent(request);
      return sendRaw(request, null).then((sent) => finish(request, sent));
    },
  };
}
