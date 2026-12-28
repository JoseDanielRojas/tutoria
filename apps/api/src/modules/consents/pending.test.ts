import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors.ts';
import { hasConsent, pendingConsents, validateGrants, type CurrentConsentRow } from './pending.ts';

const S1 = '5a100000-0000-0000-0000-000000000000';
const at = new Date('2026-12-01T00:00:00Z');
const row = (
  consent_type: CurrentConsentRow['consent_type'],
  student_id: string | null,
  granted = true,
  document_version = '1.0',
): CurrentConsentRow => ({ consent_type, student_id, granted, document_version, created_at: at });

describe('BE-X-05 / BE-AUTH-07 pending consents', () => {
  it('BE-AUTH-07 lists missing account and student consents', () => {
    expect(pendingConsents([], [S1])).toEqual([
      { type: 'terms', studentId: null, currentVersion: '1.0', reason: 'missing' },
      { type: 'privacy_policy', studentId: null, currentVersion: '1.0', reason: 'missing' },
      { type: 'minor_profile', studentId: S1, currentVersion: '1.0', reason: 'missing' },
      { type: 'ai_processing', studentId: S1, currentVersion: '1.0', reason: 'missing' },
    ]);
  });

  it('BE-X-05 revoked and outdated consents are pending; granted current ones are not', () => {
    const rows = [
      row('terms', null),
      row('privacy_policy', null, true, '0.9'),
      row('minor_profile', S1),
      row('ai_processing', S1, false),
    ];
    expect(pendingConsents(rows, [S1]).map((p) => [p.type, p.reason])).toEqual([
      ['privacy_policy', 'outdated'],
      ['ai_processing', 'revoked'],
    ]);
    expect(hasConsent(rows, 'minor_profile', S1)).toBe(true);
    expect(hasConsent(rows, 'ai_processing', S1)).toBe(false);
    expect(pendingConsents(rows, [S1], false).map((p) => p.type)).toEqual(['ai_processing']);
  });

  it('BE-AUTH-01 validateGrants rejects unexpected types, duplicates and old versions', () => {
    const ok = { type: 'terms', version: '1.0', granted: true } as const;
    expect(() => validateGrants([ok], ['terms'])).not.toThrow();
    for (const bad of [
      [{ ...ok, type: 'minor_profile' as const }],
      [ok, ok],
      [{ ...ok, version: '0.1' }],
    ]) {
      expect(() => validateGrants(bad, ['terms'])).toThrow(AppError);
    }
  });
});
