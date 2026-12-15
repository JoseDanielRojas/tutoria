import { scrubBreadcrumb, scrubEvent } from './scrub';

describe('FE-X-08 / M01-R18 monitoring scrubbing', () => {
  it('M01-AC12 keeps only the user id', () => {
    const out = scrubEvent({
      user: { id: 'p_1', email: 'ana@example.com', username: 'Ana', ip_address: '1.2.3.4' },
    });
    expect(out.user).toEqual({ id: 'p_1' });
  });

  it('M01-AC12 drops request bodies, cookies, query strings and auth headers', () => {
    const out = scrubEvent({
      request: {
        url: 'https://api/v1/students',
        data: { displayName: 'Sofía', birthDate: '2016-03-01', pin: '1234' },
        cookies: 'sid=1',
        query_string: 'q=Sofía',
        headers: { Authorization: 'Bearer x', 'Content-Type': 'application/json' },
      },
    });
    expect(out.request).toEqual({
      url: 'https://api/v1/students',
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('M01-AC12 removes extra context entirely', () => {
    const out = scrubEvent({ extra: { studentName: 'Sofía', text: 'mi respuesta' } });
    expect(out.extra).toBeUndefined();
  });

  it('M01-AC12 breadcrumbs keep ids and drop content', () => {
    const crumb = scrubBreadcrumb({
      category: 'ui.click',
      message: 'Sofía tapped Enviar',
      data: { sessionId: 's_1', text: '2/4 es igual', email: 'a@b.c', status: 200 },
    });
    expect(crumb).toEqual({ category: 'ui.click', data: { sessionId: 's_1', status: 200 } });
  });

  it('keeps navigation route messages', () => {
    const crumb = scrubBreadcrumb({ category: 'navigation', message: '/session/s_1' });
    expect(crumb.message).toBe('/session/s_1');
  });
});

describe('M03-R20 material events keep counts and kinds, never content', () => {
  it('M03-AC10 keeps numeric counts and a one-word kind', () => {
    const crumb = scrubBreadcrumb({
      category: 'app',
      message: 'materials.confirmed',
      data: { materialId: 'mat_1', pillarCount: 4, total: 3, kind: 'new_topic' },
    });
    expect(crumb.data).toEqual({
      materialId: 'mat_1',
      pillarCount: 4,
      total: 3,
      kind: 'new_topic',
    });
  });

  it('M03-AC10 drops titles, extracted text and counts that are not numbers', () => {
    const crumb = scrubBreadcrumb({
      category: 'app',
      message: 'materials.confirmed',
      data: {
        kind: 'Sumar fracciones',
        pillarCount: 'Fracciones',
        topicTitle: 'Fracciones',
        extractedText: '1/2 + 1/4 = 3/4',
        pillars: ['Sumar fracciones'],
      },
    });
    expect(crumb.data).toBeUndefined();
  });

  it('M03-AC10 strips the token from a signed upload URL', () => {
    const crumb = scrubBreadcrumb({
      category: 'fetch',
      data: {
        method: 'PUT',
        url: 'https://storage.tutoria.test/object/upload/sign/materials/p_1.jpg?token=signed',
        status_code: 200,
      },
    });
    expect(crumb).toEqual({
      category: 'fetch',
      data: {
        method: 'PUT',
        url: 'https://storage.tutoria.test/object/upload/sign/materials/p_1.jpg',
        status_code: 200,
      },
    });
  });
});

describe('M01-R18 auth redirects never reach monitoring', () => {
  it('M01-R18 strips ?code= and the fragment from navigation crumbs', () => {
    const crumb = scrubBreadcrumb({
      category: 'navigation',
      message: '/callback?code=secret',
      data: { from: '/sign-in', to: '/callback?code=secret#access_token=t' },
    });
    expect(crumb).toEqual({
      category: 'navigation',
      message: '/callback',
      data: { from: '/sign-in', to: '/callback' },
    });
  });

  it('M01-R18 strips the query from request and fetch URLs', () => {
    const out = scrubEvent({
      request: { url: 'https://app.example/callback?code=secret' },
      breadcrumbs: [
        { category: 'fetch', data: { url: 'https://x/v1/schools?q=Liceo', method: 'GET' } },
      ],
    });
    expect(out.request).toEqual({ url: 'https://app.example/callback' });
    expect(out.breadcrumbs?.[0]?.data).toEqual({ url: 'https://x/v1/schools', method: 'GET' });
  });
});
