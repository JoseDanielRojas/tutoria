import type { Messages } from './es-CR.ts';

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

// English is kept ready (scope §11); every key must exist in es-CR first.
export const en: Shape<Messages> = {
  app: {
    name: 'Frankie TutorIA',
  },
  common: {
    loading: 'Loading…',
    retry: 'Retry',
    offline: 'You are offline. Check your connection.',
    error: 'Something went wrong. Try again.',
    soon: 'Coming soon',
    back: 'Back',
  },
  nav: {
    student: {
      today: 'Today',
      subjects: 'Subjects',
      plan: 'Plan',
      achievements: 'Achievements',
    },
    guardian: {
      home: 'Home',
      calendar: 'Calendar',
      material: 'Material',
      plan: 'Plan',
      reports: 'Reports',
      settings: 'Settings',
    },
    a11y: {
      main: 'Main navigation',
    },
  },
  auth: {
    welcomeTitle: 'An AI tutor for your family',
    welcomeBody: "Lessons and reviews built from your child's own material.",
    createAccount: 'Create account',
    haveAccount: 'I already have an account',
  },
  placeholder: {
    body: 'This screen is built in its own task.',
  },
  shell: {
    studentPreview: 'Open student mode (development)',
  },
};
