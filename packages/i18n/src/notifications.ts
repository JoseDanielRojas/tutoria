// Push notification texts (specs/backend.md §12, BE-NOT-01, BE-SAF-06, BE-AI-04). Spanish first.
// Privacy: texts never include names, message content, excerpts or event titles; they show on
// lock screens and travel through Expo/APNs/FCM. Deep-link ids go in the notification `data`.
import type { Locale } from './locales.ts';

export type NotificationTextKey =
  | 'daily_session'
  | 'exam_upcoming'
  | 'plan_updated'
  | 'achievement'
  | 'pillar_to_reinforce'
  | 'safety'
  | 'new_notice'
  | 'weekly_summary'
  | 'budget_warning';

/** Notification types the server creates on its own (safety alerts, AI budget). */
export const SERVER_NOTIFICATION_TYPES = ['safety', 'budget_warning'] as const;
export type ServerNotificationType = (typeof SERVER_NOTIFICATION_TYPES)[number];

export interface NotificationTextParams {
  /** Subject display name (e.g. "Matemáticas"), when known. */
  subject?: string | null;
  /** Days until an exam (exam_upcoming). */
  days?: number;
  /** Minutes of today's study (daily_session). */
  minutes?: number;
}

export interface NotificationText {
  title: string;
  body: string;
}

type Catalog = Record<NotificationTextKey, (p: NotificationTextParams) => NotificationText>;

const es: Catalog = {
  daily_session: (p) => ({
    title: '¡Hora de estudiar!',
    body:
      p.minutes !== undefined
        ? `Hoy toca tu sesión de estudio de ${p.minutes} minutos.`
        : 'Hoy toca tu sesión de estudio.',
  }),
  exam_upcoming: (p) => {
    const what = p.subject ? `Examen de ${p.subject}` : 'Examen';
    const when = p.days === 1 ? 'mañana' : `en ${p.days ?? 3} días`;
    return { title: `${what} ${when}`, body: 'Revisá el plan de estudio para llegar preparados.' };
  },
  plan_updated: () => ({
    title: 'Plan de estudio actualizado',
    body: 'Agregamos tareas por un examen próximo.',
  }),
  achievement: () => ({ title: '¡Nuevo logro!', body: 'Hay un avance para celebrar.' }),
  pillar_to_reinforce: (p) => ({
    title: 'Un tema necesita refuerzo',
    body: p.subject
      ? `Hay un pilar de ${p.subject} para repasar.`
      : 'Hay un pilar para repasar con calma.',
  }),
  safety: () => ({
    title: 'Alerta de bienestar',
    body: 'Detectamos algo en una sesión que puede necesitar tu atención. Abrí la app para revisarlo.',
  }),
  new_notice: () => ({ title: 'Nuevo aviso de la escuela', body: 'Tenés un aviso para revisar.' }),
  weekly_summary: () => ({
    title: 'Resumen semanal',
    body: 'Ya está listo el resumen de la semana.',
  }),
  budget_warning: () => ({
    title: 'Uso de TutorIA este mes',
    body: 'Tu familia ya usó el 80 % del presupuesto mensual de inteligencia artificial.',
  }),
};

const en: Catalog = {
  daily_session: (p) => ({
    title: 'Time to study!',
    body:
      p.minutes !== undefined
        ? `Today's study session is ${p.minutes} minutes.`
        : "Today's study session is ready.",
  }),
  exam_upcoming: (p) => {
    const what = p.subject ? `${p.subject} exam` : 'Exam';
    const when = p.days === 1 ? 'tomorrow' : `in ${p.days ?? 3} days`;
    return { title: `${what} ${when}`, body: 'Check the study plan to be ready.' };
  },
  plan_updated: () => ({
    title: 'Study plan updated',
    body: 'We added tasks for an upcoming exam.',
  }),
  achievement: () => ({ title: 'New achievement!', body: 'There is progress to celebrate.' }),
  pillar_to_reinforce: (p) => ({
    title: 'A topic needs reinforcement',
    body: p.subject ? `A ${p.subject} pillar needs review.` : 'A pillar needs review.',
  }),
  safety: () => ({
    title: 'Wellbeing alert',
    body: 'Something in a session may need your attention. Open the app to review it.',
  }),
  new_notice: () => ({ title: 'New school notice', body: 'You have a notice to review.' }),
  weekly_summary: () => ({ title: 'Weekly summary', body: "The week's summary is ready." }),
  budget_warning: () => ({
    title: 'TutorIA usage this month',
    body: 'Your family has used 80% of its monthly AI budget.',
  }),
};

const CATALOGS: Record<Locale, Catalog> = { 'es-CR': es, en };

/** Title and body of a push notification in the recipient's locale (falls back to es-CR). */
export function notificationText(
  locale: string,
  key: NotificationTextKey,
  params: NotificationTextParams = {},
): NotificationText {
  const catalog = locale.startsWith('en') ? CATALOGS.en : CATALOGS['es-CR'];
  return catalog[key](params);
}
