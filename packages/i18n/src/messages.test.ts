import { describe, expect, it } from 'vitest';
import { resolveLocale, translate } from './index.ts';

describe('server messages', () => {
  it('BE-SAF-02 the safety protocol is a static Spanish template with help lines', () => {
    const text = translate('tutor.safety.protocol');
    expect(text).toContain('1147');
    expect(text).toContain('911');
  });

  it('interpolates named placeholders and resolves locales', () => {
    expect(translate('tutor.summary.achievement', { understood: 2, total: 3 })).toBe(
      'Entendiste 2 de 3 pilares de este tema.',
    );
    expect(translate('notifications.pillarToReinforce.body', { student: 'Ana' })).toContain(
      '{objective}',
    );
    expect(resolveLocale('es-CR')).toBe('es-CR');
    expect(resolveLocale('en-US')).toBe('en');
    expect(resolveLocale(null)).toBe('es-CR');
  });
});
