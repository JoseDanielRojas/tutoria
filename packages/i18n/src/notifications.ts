// Server-generated notification texts (push title/body). Spanish first (CLAUDE.md).
// Never put student content, excerpts or names in these: they show on lock screens.
import type { Locale } from './locales.ts';

export const SERVER_NOTIFICATION_TYPES = ['safety', 'budget_warning'] as const;
export type ServerNotificationType = (typeof SERVER_NOTIFICATION_TYPES)[number];

export interface NotificationText {
  title: string;
  body: string;
}

const TEXT: Record<Locale, Record<ServerNotificationType, NotificationText>> = {
  'es-CR': {
    safety: {
      title: 'Alerta de bienestar',
      body: 'Detectamos algo en una sesión que puede necesitar tu atención. Abrí la app para revisarlo.',
    },
    budget_warning: {
      title: 'Uso de TutorIA este mes',
      body: 'Tu familia ya usó el 80 % del presupuesto mensual de inteligencia artificial.',
    },
  },
  en: {
    safety: {
      title: 'Wellbeing alert',
      body: 'Something in a session may need your attention. Open the app to review it.',
    },
    budget_warning: {
      title: 'TutorIA usage this month',
      body: 'Your family has used 80% of its monthly AI budget.',
    },
  },
};

/** Text for a server notification; unknown locales fall back to Spanish (es-CR). */
export function notificationText(type: ServerNotificationType, locale: string): NotificationText {
  const known = (Object.keys(TEXT) as Locale[]).find((l) => l === locale);
  return TEXT[known ?? 'es-CR'][type];
}
