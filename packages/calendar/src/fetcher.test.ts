import { describe, expect, it, vi } from 'vitest';
import { CalendarSourceError } from './errors.ts';
import type { FetchLike } from './fetcher.ts';
import {
  createHttpIcalFetcher,
  isPrivateAddress,
  normalizeIcalUrl,
  publicOnlyFetch,
  publicOnlyLookup,
} from './fetcher.ts';

const SECRET_URL = 'https://calendar.example.com/private-abc123/basic.ics';

function fakeFetch(responses: Response[]): { fetchImpl: FetchLike; urls: string[] } {
  const urls: string[] = [];
  const fetchImpl: FetchLike = (input) => {
    urls.push(input.toString());
    const res = responses.shift();
    return res ? Promise.resolve(res) : Promise.reject(new Error('no more responses'));
  };
  return { fetchImpl, urls };
}

async function expectCode(p: Promise<unknown>, code: string): Promise<CalendarSourceError> {
  const err: unknown = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(CalendarSourceError);
  const e = err as CalendarSourceError;
  expect(e.code).toBe(code);
  expect(e.message).not.toContain('abc123');
  return e;
}

describe('BE-CAL-03 resolved address check', () => {
  it.each([
    ['127.0.0.1', true],
    ['10.0.0.8', true],
    ['169.254.169.254', true],
    ['::1', true],
    ['::ffff:7f00:1', true],
    ['::ffff:8.8.8.8', false],
    ['2002:808:808::', false],
    ['8.8.8.8', false],
    ['2606:4700::1111', false],
    ['not-an-ip', true],
  ])('BE-CAL-03 isPrivateAddress(%s) is %s', (ip, expected) => {
    expect(isPrivateAddress(ip)).toBe(expected);
  });

  it('BE-CAL-03 a public name that resolves to an internal IP is refused at connect time', async () => {
    // localhost resolves to a loopback address, like 127.0.0.1.nip.io would.
    const err = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
      publicOnlyLookup('localhost', {}, (e) => {
        resolve(e);
      });
    });
    expect(err?.code).toBe('EADDRNOTALLOWED');
    // The production fetch uses that lookup, so it never opens the connection.
    const fetchErr: unknown = await publicOnlyFetch(new URL('https://localhost/a.ics'), {}).then(
      () => null,
      (e: unknown) => e,
    );
    expect((fetchErr as NodeJS.ErrnoException | null)?.code).toBe('EADDRNOTALLOWED');
  });
});

describe('BE-CAL-01 BE-CAL-03 iCal URL validation', () => {
  it('BE-CAL-03 accepts https and rewrites webcal:// to https://', () => {
    expect(normalizeIcalUrl(SECRET_URL).toString()).toBe(SECRET_URL);
    expect(normalizeIcalUrl('webcal://calendar.example.com/a.ics').toString()).toBe(
      'https://calendar.example.com/a.ics',
    );
  });

  it.each([
    'http://calendar.example.com/a.ics',
    'ftp://calendar.example.com/a.ics',
    'https://user:pass@calendar.example.com/a.ics',
    'https://localhost/a.ics',
    'https://intranet/a.ics',
    'https://printer.local/a.ics',
    'https://127.0.0.1/a.ics',
    'https://10.1.2.3/a.ics',
    'https://192.168.0.10/a.ics',
    'https://172.16.5.5/a.ics',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/a.ics',
    'https://[fd00::1]/a.ics',
    'https://calendar.example.com:8443/a.ics',
    'https://[::ffff:127.0.0.1]/a.ics',
    'https://[::ffff:169.254.169.254]/latest/meta-data',
    'https://[::ffff:7f00:1]/a.ics',
    'https://[::127.0.0.1]/a.ics',
    'https://[64:ff9b::a9fe:a9fe]/a.ics',
    'https://[2002:7f00:1::]/a.ics',
    'https://[fe80::1]/a.ics',
    'https://localhost./a.ics',
    'https://metadata.google.internal./computeMetadata/v1',
    'https://intranet./a.ics',
    'not a url',
  ])('BE-CAL-03 rejects %s', (url) => {
    expect(() => normalizeIcalUrl(url)).toThrow(CalendarSourceError);
  });
});

describe('BE-CAL-03 createHttpIcalFetcher (injected fetch, no network)', () => {
  it('BE-CAL-03 returns the body of a 200 response', async () => {
    const { fetchImpl, urls } = fakeFetch([new Response('BEGIN:VCALENDAR', { status: 200 })]);
    const fetcher = createHttpIcalFetcher({ fetchImpl });
    await expect(fetcher.fetchText(new URL(SECRET_URL))).resolves.toBe('BEGIN:VCALENDAR');
    expect(urls).toEqual([SECRET_URL]);
  });

  it('BE-CAL-03 maps HTTP errors without leaking the URL', async () => {
    const { fetchImpl } = fakeFetch([new Response('nope', { status: 404 })]);
    const e = await expectCode(
      createHttpIcalFetcher({ fetchImpl }).fetchText(new URL(SECRET_URL)),
      'fetch_failed',
    );
    expect(e.status).toBe(404);
  });

  it('BE-CAL-03 maps network errors to fetch_failed', async () => {
    const { fetchImpl } = fakeFetch([]);
    await expectCode(
      createHttpIcalFetcher({ fetchImpl }).fetchText(new URL(SECRET_URL)),
      'fetch_failed',
    );
  });

  it('BE-CAL-03 follows redirects to public https hosts only', async () => {
    const ok = fakeFetch([
      new Response(null, { status: 302, headers: { location: 'https://cdn.example.com/a.ics' } }),
      new Response('BEGIN:VCALENDAR', { status: 200 }),
    ]);
    await expect(
      createHttpIcalFetcher({ fetchImpl: ok.fetchImpl }).fetchText(new URL(SECRET_URL)),
    ).resolves.toBe('BEGIN:VCALENDAR');
    expect(ok.urls[1]).toBe('https://cdn.example.com/a.ics');

    const evil = fakeFetch([
      new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/x' } }),
    ]);
    await expectCode(
      createHttpIcalFetcher({ fetchImpl: evil.fetchImpl }).fetchText(new URL(SECRET_URL)),
      'invalid_url',
    );
    expect(evil.urls).toHaveLength(1);
  });

  it('BE-CAL-03 stops after too many redirects', async () => {
    const loop = (): Response =>
      new Response(null, { status: 301, headers: { location: 'https://calendar.example.com/x' } });
    const { fetchImpl } = fakeFetch([loop(), loop(), loop()]);
    await expectCode(
      createHttpIcalFetcher({ fetchImpl, maxRedirects: 2 }).fetchText(new URL(SECRET_URL)),
      'fetch_failed',
    );
  });

  it('BE-CAL-03 caps the body size (declared and streamed)', async () => {
    const declared = fakeFetch([
      new Response('x', { status: 200, headers: { 'content-length': '999999' } }),
    ]);
    await expectCode(
      createHttpIcalFetcher({ fetchImpl: declared.fetchImpl, maxBytes: 10 }).fetchText(
        new URL(SECRET_URL),
      ),
      'fetch_too_large',
    );
    const streamed = fakeFetch([new Response('x'.repeat(50), { status: 200 })]);
    await expectCode(
      createHttpIcalFetcher({ fetchImpl: streamed.fetchImpl, maxBytes: 10 }).fetchText(
        new URL(SECRET_URL),
      ),
      'fetch_too_large',
    );
  });

  it('BE-CAL-03 maps a timeout to fetch_timeout', async () => {
    const fetchImpl = vi.fn<FetchLike>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(
              init.signal?.reason instanceof Error ? init.signal.reason : new Error('aborted'),
            );
          });
        }),
    );
    await expectCode(
      createHttpIcalFetcher({ fetchImpl, timeoutMs: 5 }).fetchText(new URL(SECRET_URL)),
      'fetch_timeout',
    );
  });

  it('BE-CAL-03 refuses an invalid start URL before fetching', async () => {
    const fetchImpl = vi.fn<FetchLike>();
    await expectCode(
      createHttpIcalFetcher({ fetchImpl }).fetchText(new URL('http://calendar.example.com/a.ics')),
      'invalid_url',
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
