import { describe, expect, it } from 'vitest';
import { createI18n, SUPPORTED_LOCALES } from './index.ts';
import { en } from './locales/en.ts';
import { esCR } from './locales/es-CR.ts';

function entries(obj: object, prefix = ''): [string, string][] {
  return Object.entries(obj).flatMap(([k, v]): [string, string][] =>
    typeof v === 'string' ? [[`${prefix}${k}`, v]] : entries(v as object, `${prefix}${k}.`),
  );
}

describe('FE-X-04 string catalogs', () => {
  it('FE-X-04 every es-CR key exists in en and vice versa', () => {
    const keys = (o: object) =>
      entries(o)
        .map(([k]) => k)
        .sort();
    expect(keys(en)).toEqual(keys(esCR));
  });

  it('FE-X-04 no empty strings in any locale', () => {
    for (const locale of [esCR, en]) {
      for (const [key, value] of entries(locale)) {
        expect(value.trim(), key).not.toBe('');
      }
    }
  });

  it('FE-X-04 createI18n resolves es-CR by default and every supported locale', () => {
    expect(createI18n().t('nav.student.today')).toBe('Hoy');
    for (const lng of SUPPORTED_LOCALES) {
      expect(createI18n(lng).t('nav.guardian.settings')).not.toBe('nav.guardian.settings');
    }
  });
});
