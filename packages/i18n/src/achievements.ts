// Server-generated guardian notification texts for achievements (BE-ENG-05, BE-NOT-01).
// Generic on purpose: no student names or content in push payloads.
import type { Locale } from './locales.ts';

export type AchievementKind =
  'objective_mastered' | 'topic_mastered' | 'hard_topic_overcome' | 'weekly_goal';

interface NotificationText {
  title: string;
  body: string;
}

const ACHIEVEMENT_TEXT: Record<Locale, Record<AchievementKind, NotificationText>> = {
  'es-CR': {
    objective_mastered: {
      title: '¡Nuevo logro!',
      body: 'Dominó un pilar de uno de sus temas. Entrá para ver su avance.',
    },
    topic_mastered: {
      title: '¡Tema dominado!',
      body: 'Dominó todos los pilares de un tema. Entrá para ver su avance.',
    },
    hard_topic_overcome: {
      title: '¡Superó un tema difícil!',
      body: 'Dominó un pilar que antes necesitaba refuerzo.',
    },
    weekly_goal: {
      title: '¡Meta semanal cumplida!',
      body: 'Cumplió su meta de estudio de esta semana.',
    },
  },
  en: {
    objective_mastered: {
      title: 'New achievement!',
      body: 'A learning objective was mastered. Open the app to see the progress.',
    },
    topic_mastered: {
      title: 'Topic mastered!',
      body: 'Every objective of a topic was mastered. Open the app to see the progress.',
    },
    hard_topic_overcome: {
      title: 'A hard topic overcome!',
      body: 'An objective that needed reinforcement is now mastered.',
    },
    weekly_goal: { title: 'Weekly goal met!', body: "This week's study goal was met." },
  },
};

export const achievementNotificationText = (
  kind: AchievementKind,
  locale: Locale = 'es-CR',
): NotificationText => ACHIEVEMENT_TEXT[locale][kind];
