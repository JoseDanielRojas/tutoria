import { INTEREST_IDS } from '@tutoria/contracts';
import { describe, expect, it } from 'vitest';
import { INTEREST_LABEL_IDS, interestMessage, interestText } from './interests.ts';
import { SUPPORTED_LOCALES } from './locales.ts';

describe('M01-R05 interest labels', () => {
  it('M01-R05 ids match INTEREST_IDS in contracts, in order', () => {
    expect([...INTEREST_LABEL_IDS]).toEqual([...INTEREST_IDS]);
  });

  it('M01-R05 every id has a non-empty label and chip in every locale', () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const id of INTEREST_LABEL_IDS) {
        const t = interestText(id, locale);
        expect(t.label.length, `${locale} ${id}`).toBeGreaterThan(0);
        expect(t.chip.length, `${locale} ${id}`).toBeGreaterThan(0);
      }
    }
  });

  it('M01-R05 es-CR texts match the reviewed table', () => {
    expect(interestText('soccer')).toEqual({ label: 'Fútbol', chip: 'con fútbol' });
    expect(interestText('art')).toEqual({ label: 'Dibujo y arte', chip: 'con dibujo' });
    expect(interestMessage('interests.nature.label')).toBe('Naturaleza (volcanes, selva, mar)');
    expect(interestMessage('interests.video-games.chip')).toBe('con videojuegos');
    expect(interestMessage('interests.video-games.chip', 'en')).toBe('with video games');
    expect(interestMessage('interests.unknown.label')).toBeUndefined();
    expect(interestMessage('interests.soccer.other')).toBeUndefined();
  });
});
