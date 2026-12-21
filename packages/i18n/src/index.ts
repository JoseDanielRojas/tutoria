// UI strings, Spanish first (CLAUDE.md: never hard-code UI strings).
import i18next, { type i18n } from 'i18next';
import { en } from './locales/en.ts';
import { esCR, type Messages } from './locales/es-CR.ts';

import { DEFAULT_LOCALE, type Locale } from './locales.ts';

export { SUPPORTED_LOCALES, DEFAULT_LOCALE } from './locales.ts';
export type { Locale } from './locales.ts';
export { translate, resolveLocale } from './messages.ts';
export type { MessageKey } from './messages.ts';
export { achievementNotificationText } from './achievements.ts';
export type { AchievementKind } from './achievements.ts';
export { notificationText, SERVER_NOTIFICATION_TYPES } from './notifications.ts';
export type {
  NotificationText,
  NotificationTextKey,
  NotificationTextParams,
  ServerNotificationType,
} from './notifications.ts';
export { INTEREST_LABEL_IDS, interestText, interestMessage } from './interests.ts';
export type { InterestLabelId, InterestText } from './interests.ts';

export const resources = {
  'es-CR': { translation: esCR },
  en: { translation: en },
} as const satisfies Record<Locale, { translation: unknown }>;

type Plugin = Parameters<i18n['use']>[0];

/**
 * Creates an isolated i18next instance (one per app root, one per test).
 * Plugins (e.g. react-i18next's `initReactI18next`) are registered before init.
 */
export function createI18n(lng: Locale = DEFAULT_LOCALE, plugins: readonly Plugin[] = []): i18n {
  const instance = i18next.createInstance();
  for (const plugin of plugins) instance.use(plugin);
  void instance.init({
    lng,
    fallbackLng: DEFAULT_LOCALE,
    resources,
    interpolation: { escapeValue: false },
    initAsync: false,
    showSupportNotice: false,
  });
  return instance;
}

export type { Messages };
