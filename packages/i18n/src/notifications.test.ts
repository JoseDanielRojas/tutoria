import { describe, expect, it } from 'vitest';
import { notificationText, SERVER_NOTIFICATION_TYPES } from './index.ts';

describe('BE-SAF-06 BE-AI-04 server notification texts', () => {
  it('BE-SAF-06 every type has Spanish and English text, Spanish is the fallback', () => {
    for (const type of SERVER_NOTIFICATION_TYPES) {
      expect(notificationText(type, 'es-CR').title).not.toBe('');
      expect(notificationText(type, 'en').body).not.toBe('');
      expect(notificationText(type, 'fr')).toEqual(notificationText(type, 'es-CR'));
    }
  });
});
