// Fetching an ical_url feed [BE-CAL-01] [BE-CAL-03]. The adapter depends on the
// injectable IcalFetcher, so tests never touch the network.
//
// The URL is a secret (private iCal links carry a token): it is never logged and
// never put in error messages. Only https (webcal:// is rewritten to https://) to
// public hosts on the default port is accepted; redirects are followed manually
// and re-validated, at most 3. The production fetcher also checks every address the
// host resolves to, at connect time, so a public name pointing at an internal IP
// (or a DNS change between validation and connection) is refused too.
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request as httpsRequest } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { Readable } from 'node:stream';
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

/** Expands an IPv6 address to 8 hextets; a dotted IPv4 tail becomes two hextets. */
function ipv6Hextets(ip: string): number[] | null {
  let v = ip.toLowerCase().split('%')[0] ?? '';
  const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number) as [number, number, number, number];
    v = `${v.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head = '', tail, extra] = v.split('::');
  if (extra !== undefined) return null;
  const left = head === '' ? [] : head.split(':');
  const right = tail === undefined || tail === '' ? [] : tail.split(':');
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  const parts = [...left, ...Array<string>(Math.max(fill, 0)).fill('0'), ...right];
  if (parts.length !== 8) return null;
  const nums = parts.map((h) => Number.parseInt(h, 16));
  return nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? nums : null;
}

const ipv4FromHextets = (hi: number, lo: number): string =>
  `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;

function isPrivateIpv6(ip: string): boolean {
  const h = ipv6Hextets(ip);
  if (!h) return true; // unparseable: refuse
  const [h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0, h6 = 0, h7 = 0] = h;
  const zeroPrefix = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0;
  if (zeroPrefix && h5 === 0) return true; // ::, ::1 and deprecated IPv4-compatible ::a.b.c.d
  // IPv4 embedded in IPv6: mapped ::ffff:a.b.c.d (in any spelling, e.g. ::ffff:7f00:1),
  // NAT64 64:ff9b::/96 and 6to4 2002::/16.
  if (zeroPrefix && h5 === 0xffff) return isPrivateIpv4(ipv4FromHextets(h6, h7));
  if (h0 === 0x64 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
    return isPrivateIpv4(ipv4FromHextets(h6, h7));
  }
  if (h0 === 0x2002) return isPrivateIpv4(ipv4FromHextets(h1, h2));
  return (
    (h0 & 0xfe00) === 0xfc00 || // unique local fc00::/7
    (h0 & 0xffc0) === 0xfe80 || // link local fe80::/10
    (h0 & 0xff00) === 0xff00 // multicast
  );
}

/** True for any address an iCal fetch must never reach (loopback, private, link local...). */
export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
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
  // A trailing dot ("localhost.", "metadata.google.internal.") is the same host.
  const host = url.hostname
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
    .replace(/\.+$/, '');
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

/** dns.lookup that refuses a host if any address it resolves to is private. */
export const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) {
      callback(err, '', 0);
      return;
    }
    const list = addresses;
    if (list.length === 0 || list.some((a) => isPrivateAddress(a.address))) {
      const blocked = Object.assign(new Error('address not allowed'), { code: 'EADDRNOTALLOWED' });
      callback(blocked, '', 0);
      return;
    }
    if (options.all === true) {
      (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
      return;
    }
    const first = list[0] as LookupAddress;
    callback(null, first.address, first.family);
  });
};

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

/** node:https GET whose connections only go to public addresses (publicOnlyLookup). */
export const publicOnlyFetch: FetchLike = (input, init) =>
  new Promise<Response>((resolve, reject) => {
    const headers = new Headers(init.headers);
    const req = httpsRequest(
      input,
      {
        method: 'GET',
        lookup: publicOnlyLookup,
        headers: Object.fromEntries(headers.entries()),
        ...(init.signal ? { signal: init.signal } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 502;
        const resHeaders = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (v === undefined) continue;
          for (const item of Array.isArray(v) ? v : [v]) resHeaders.append(k, item);
        }
        const body = NULL_BODY_STATUSES.has(status)
          ? null
          : (Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>);
        if (body === null) res.resume();
        resolve(new Response(body, { status, headers: resHeaders }));
      },
    );
    req.on('error', (err) => {
      reject(
        init.signal?.aborted === true && init.signal.reason instanceof Error
          ? init.signal.reason
          : err,
      );
    });
    req.end();
  });

/** Production fetcher (public-only connections, timeout, size cap, validated redirects). */
export function createHttpIcalFetcher(options: HttpIcalFetcherOptions = {}): IcalFetcher {
  const fetchImpl: FetchLike = options.fetchImpl ?? publicOnlyFetch;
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
