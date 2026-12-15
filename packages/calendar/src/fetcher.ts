// Fetching an ical_url feed [BE-CAL-01] [BE-CAL-03]. The adapter depends on the
// injectable IcalFetcher, so tests never touch the network.
//
// The URL is a secret (private iCal links carry a token): it is never logged and
// never put in error messages. Only https (webcal:// is rewritten to https://) to
// public hosts on the default port is accepted; redirects are followed manually
// and re-validated, at most 3.
import { isIP } from 'node:net';
import { CalendarSourceError } from './errors.ts';
import { ICS_MAX_BYTES } from './ical.ts';

export interface IcalFetcher {
  fetchText(url: URL): Promise<string>;
}

function isPrivateIpv4(ip: string): boolean {
  const [a = 0, b = 0] = ip.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function isPrivateIpv6(ip: string): boolean {
  const v = ip.toLowerCase();
  if (v === '::' || v === '::1') return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (mapped?.[1]) return isPrivateIpv4(mapped[1]);
  return /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff');
}

/** Validates and normalizes a user-supplied iCal URL; throws `invalid_url`. */
export function normalizeIcalUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/^webcals?:\/\//i, 'https://'));
  } catch {
    throw new CalendarSourceError('invalid_url');
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') {
    throw new CalendarSourceError('invalid_url');
  }
  if (url.port !== '' && url.port !== '443') throw new CalendarSourceError('invalid_url');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const ipVersion = isIP(host);
  if (
    host === '' ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (ipVersion === 0 && !host.includes('.')) ||
    (ipVersion === 4 && isPrivateIpv4(host)) ||
    (ipVersion === 6 && isPrivateIpv6(host))
  ) {
    throw new CalendarSourceError('invalid_url');
  }
  return url;
}

export type FetchLike = (input: URL, init: RequestInit) => Promise<Response>;

export interface HttpIcalFetcherOptions {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
}

async function readLimited(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get('content-length') ?? '0');
  if (declared > maxBytes) throw new CalendarSourceError('fetch_too_large');
  if (!res.body) return '';
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new CalendarSourceError('fetch_too_large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Production fetcher (global fetch, timeout, size cap, validated redirects). */
export function createHttpIcalFetcher(options: HttpIcalFetcherOptions = {}): IcalFetcher {
  const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxBytes = options.maxBytes ?? ICS_MAX_BYTES;
  const maxRedirects = options.maxRedirects ?? 3;

  return {
    async fetchText(start: URL): Promise<string> {
      let url = normalizeIcalUrl(start.toString());
      const signal = AbortSignal.timeout(timeoutMs);
      for (let hop = 0; ; hop++) {
        let res: Response;
        try {
          res = await fetchImpl(url, {
            method: 'GET',
            redirect: 'manual',
            signal,
            headers: { accept: 'text/calendar, text/plain;q=0.9, */*;q=0.1' },
          });
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'TimeoutError') {
            throw new CalendarSourceError('fetch_timeout');
          }
          throw new CalendarSourceError('fetch_failed');
        }
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location || hop >= maxRedirects)
            throw new CalendarSourceError('fetch_failed', res.status);
          url = normalizeIcalUrl(new URL(location, url).toString());
          continue;
        }
        if (!res.ok) throw new CalendarSourceError('fetch_failed', res.status);
        try {
          return await readLimited(res, maxBytes);
        } catch (err: unknown) {
          if (err instanceof CalendarSourceError) throw err;
          if (err instanceof Error && err.name === 'TimeoutError') {
            throw new CalendarSourceError('fetch_timeout');
          }
          throw new CalendarSourceError('fetch_failed');
        }
      }
    },
  };
}
