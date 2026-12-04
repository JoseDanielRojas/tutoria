import { buildConsentGroups } from './consent-groups';
import type { ConsentState } from './consents-api';

const state = (overrides: Partial<ConsentState>): ConsentState => ({
  type: 'terms',
  studentId: null,
  version: '1.0',
  granted: true,
  decidedAt: '2026-10-01T15:00:00Z',
  currentVersion: '1.0',
  ...overrides,
});

const sofia = { id: 's1', displayName: 'Sofía' };
const docs = [
  { type: 'terms', version: '1.1', url: 'https://example.test/terms' },
  { type: 'ai_processing', version: '1.0', url: 'https://example.test/ai' },
];

describe('M01-R15 consent groups', () => {
  it('M01-R15 puts the account consents first, then each student with both of theirs', () => {
    const groups = buildConsentGroups([], [sofia], []);

    expect(groups.map((g) => g.student?.id ?? null)).toEqual([null, 's1']);
    expect(groups[0]?.items.map((i) => i.type)).toEqual(['terms', 'privacy_policy']);
    expect(groups[1]?.items.map((i) => [i.type, i.studentId])).toEqual([
      ['minor_profile', 's1'],
      ['ai_processing', 's1'],
    ]);
  });

  it('M01-R15 BE-X-05 tells granted, outdated, withdrawn and never-decided consents apart', () => {
    const groups = buildConsentGroups(
      [
        state({ type: 'terms', version: '1.0', currentVersion: '1.1' }),
        state({ type: 'privacy_policy' }),
        state({ type: 'minor_profile', studentId: 's1', granted: false }),
      ],
      [sofia],
      docs,
    );
    const status = groups.flatMap((g) => g.items.map((i) => [i.type, i.status]));

    expect(status).toEqual([
      ['terms', 'outdated'],
      ['privacy_policy', 'granted'],
      ['minor_profile', 'revoked'],
      ['ai_processing', 'missing'],
    ]);
  });

  it('M01-R15 decides with the current document version and links its full text', () => {
    const [account, student] = buildConsentGroups(
      [
        state({ type: 'terms', currentVersion: '1.1' }),
        state({ type: 'privacy_policy', currentVersion: '2.0' }),
      ],
      [sofia],
      docs,
    );

    // The legal documents win; the consent's own `currentVersion` is the fallback.
    expect(account?.items[0]).toMatchObject({ currentVersion: '1.1', url: docs[0]?.url });
    expect(account?.items[1]).toMatchObject({ currentVersion: '2.0', url: null });
    // No decision and no document: nothing to send, so the screen offers no action.
    expect(student?.items[0]).toMatchObject({ status: 'missing', currentVersion: null });
  });

  it('M01-R15 ignores consents of other students and of later modules', () => {
    const [account, student] = buildConsentGroups(
      [
        state({ type: 'calendar_access' }),
        state({ type: 'minor_profile', studentId: 'someone-else' }),
      ],
      [sofia],
      [],
    );

    expect(account?.items.map((i) => i.type)).toEqual(['terms', 'privacy_policy']);
    expect(student?.items[0]?.status).toBe('missing');
  });
});
