import { describe, expect, it } from 'vitest';
import { notificationText, SERVER_NOTIFICATION_TYPES } from './index.ts';

describe('notification texts [BE-NOT-01]', () => {
  it('BE-NOT-01 exam_upcoming says "mañana" one day before and the days otherwise', () => {
    expect(
      notificationText('es-CR', 'exam_upcoming', { days: 1, subject: 'Matemáticas' }).title,
    ).toBe('Examen de Matemáticas mañana');
    expect(notificationText('es-CR', 'exam_upcoming', { days: 3 }).title).toBe('Examen en 3 días');
  });

  it('BE-NOT-01 falls back to Spanish and supports English', () => {
    expect(notificationText('fr', 'achievement').title).toBe('¡Nuevo logro!');
    expect(notificationText('en', 'achievement').title).toBe('New achievement!');
  });
});

describe('BE-SAF-06 BE-AI-04 server notification texts', () => {
  it('BE-SAF-06 every server type has Spanish and English text, Spanish is the fallback', () => {
    for (const type of SERVER_NOTIFICATION_TYPES) {
      expect(notificationText('es-CR', type).title).not.toBe('');
      expect(notificationText('en', type).body).not.toBe('');
      expect(notificationText('fr', type)).toEqual(notificationText('es-CR', type));
    }
  });
});
