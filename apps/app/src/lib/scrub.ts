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
        data?: unknown;
        cookies?: unknown;
        query_string?: unknown;
        headers?: Record<string, string> | undefined;
      }
    | undefined;
  extra?: Dict | undefined;
  breadcrumbs?: ScrubbableBreadcrumb[] | undefined;
}

const SAFE_DATA_KEY = /^(id|.+Id|.+_id|status|status_code|method|code|route|from|to)$/;

function safeData(data: Dict | undefined): Dict | undefined {
  if (!data) return undefined;
  const kept = Object.entries(data).filter(
    ([k, v]) => SAFE_DATA_KEY.test(k) && (typeof v === 'string' || typeof v === 'number'),
  );
  return kept.length ? Object.fromEntries(kept) : undefined;
}

export function scrubBreadcrumb<B extends ScrubbableBreadcrumb>(crumb: B): B {
  const out: B = { ...crumb };
  const o: ScrubbableBreadcrumb = out;
  // Navigation crumbs keep their message (a route path with ids only); everything else loses it.
  if (o.category !== 'navigation') delete o.message;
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
    o.request = { ...req, ...(safeHeaders ? { headers: safeHeaders } : {}) };
  }
  delete o.extra;
  if (o.breadcrumbs) o.breadcrumbs = o.breadcrumbs.map((b) => scrubBreadcrumb(b));
  return out;
}
