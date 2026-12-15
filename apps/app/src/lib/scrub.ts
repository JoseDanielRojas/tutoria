// FE-X-08 / M01-R18: nothing about the student leaves the device through monitoring.
// Allowlist approach: keep identifiers and technical fields, drop everything else.

type Dict = Record<string, unknown>;

export interface ScrubbableBreadcrumb {
  category?: string | undefined;
  message?: string | undefined;
  data?: Dict | undefined;
}

export interface ScrubbableEvent {
  user?: { id?: string | number | undefined } | undefined;
  request?:
    | {
        url?: string | undefined;
        data?: unknown;
        cookies?: unknown;
        query_string?: unknown;
        headers?: Record<string, string> | undefined;
      }
    | undefined;
  extra?: Dict | undefined;
  breadcrumbs?: ScrubbableBreadcrumb[] | undefined;
}

/**
 * Drops the query string and fragment of a URL or route. Auth redirects carry `?code=` and
 * implicit-flow tokens in `#access_token=`; search screens carry what the guardian typed.
 */
export function stripUrl(value: string): string {
  const cut = value.search(/[?#]/);
  return cut === -1 ? value : value.slice(0, cut);
}

/** A logger event name such as `api.error`: lowercase identifiers joined by at least one dot. */
export const EVENT_NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

const URL_DATA_KEY = /^(from|to|url|route)$/;

const SAFE_DATA_KEY = /^(id|.+Id|.+_id|status|status_code|method|code|route|from|to|url)$/;

/** Counts (M03-R20): `count`, `total` or `*Count`, numbers only. */
const COUNT_DATA_KEY = /^(count|total|.+Count)$/;

/** An error or outcome kind (M03-R20): one short identifier, never a phrase or a title. */
const KIND_DATA_KEY = /^kind$/;
const KIND_VALUE = /^[a-z][a-z0-9_]{0,39}$/i;

function isSafeField(key: string, value: unknown): boolean {
  if (COUNT_DATA_KEY.test(key)) return typeof value === 'number' && Number.isFinite(value);
  if (KIND_DATA_KEY.test(key)) return typeof value === 'string' && KIND_VALUE.test(value);
  return SAFE_DATA_KEY.test(key) && (typeof value === 'string' || typeof value === 'number');
}

/**
 * Keeps only identifier and technical fields (`id`, `*Id`, `status`, `code`, `method`, `route`...)
 * with string or number values, numeric counts and a one-word `kind`; URL-like fields lose their
 * query string, so a signed URL loses its token.
 */
export function safeData(data: Dict | undefined): Dict | undefined {
  if (!data) return undefined;
  const kept = Object.entries(data)
    .filter(([k, v]) => isSafeField(k, v))
    .map(([k, v]) => [k, URL_DATA_KEY.test(k) && typeof v === 'string' ? stripUrl(v) : v]);
  return kept.length ? Object.fromEntries(kept) : undefined;
}

export function scrubBreadcrumb<B extends ScrubbableBreadcrumb>(crumb: B): B {
  const out: B = { ...crumb };
  const o: ScrubbableBreadcrumb = out;
  // Navigation crumbs keep their message (a route path with ids only), and app crumbs keep a
  // dotted event name from the logger; everything else loses it.
  if (o.category === 'navigation') {
    if (o.message) o.message = stripUrl(o.message);
  } else if (!(o.category === 'app' && o.message && EVENT_NAME.test(o.message))) {
    delete o.message;
  }
  const kept = safeData(o.data);
  if (kept) o.data = kept;
  else delete o.data;
  return out;
}

export function scrubEvent<E extends ScrubbableEvent>(event: E): E {
  const out: E = { ...event };
  const o: ScrubbableEvent = out;
  if (o.user) o.user = o.user.id !== undefined ? { id: o.user.id } : undefined;
  if (o.request) {
    const { data: _d, cookies: _c, query_string: _q, headers, ...req } = o.request;
    const safeHeaders = headers
      ? Object.fromEntries(
          Object.entries(headers).filter(([k]) => !/authorization|cookie/i.test(k)),
        )
      : undefined;
    if (req.url) req.url = stripUrl(req.url);
    o.request = { ...req, ...(safeHeaders ? { headers: safeHeaders } : {}) };
  }
  delete o.extra;
  if (o.breadcrumbs) o.breadcrumbs = o.breadcrumbs.map((b) => scrubBreadcrumb(b));
  return out;
}
