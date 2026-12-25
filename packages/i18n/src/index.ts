// UI strings, Spanish first (CLAUDE.md: never hard-code UI strings).
// TODO(FE): string catalogs for es-CR and en; owned with the frontend.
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
