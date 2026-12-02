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
    signIn: {
      title: 'Sign in',
      submit: 'Sign in',
      magicLink: 'Email me a sign-in link',
      switch: 'No account yet? Create one',
    },
    signUp: {
      title: 'Create your account',
      body: 'You create the family account. Then you add your children.',
      submit: 'Create account',
      switch: 'Already have an account? Sign in',
    },
    fields: {
      email: 'Email',
      password: 'Password',
      passwordHint: 'At least {{count}} characters',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
    },
    providers: {
      google: 'Continue with Google',
      apple: 'Continue with Apple',
      divider: 'or with your email',
    },
    checkEmail: {
      title: 'Check your email',
      magicLink: 'We sent a sign-in link to {{email}}. Open it on this device.',
      confirm: 'We sent a link to confirm your account to {{email}}.',
    },
    callback: {
      loading: 'Signing in…',
      retry: 'Back to sign in',
    },
    errors: {
      emailRequired: 'Enter a valid email address.',
      passwordRequired: 'Enter your password.',
      invalidCredentials: 'The email or password is not correct.',
      emailTaken: 'An account with that email already exists. Sign in instead.',
      weakPassword: 'The password must have at least {{count}} characters.',
      invalidEmail: 'Check the email address.',
      rateLimited: 'Too many attempts. Wait a moment and try again.',
      linkInvalid: 'The link is not valid or has expired. Ask for a new one.',
      offline: 'No connection. Check your internet and try again.',
      unavailable: 'Sign-in is not available right now.',
      unknown: 'Something went wrong. Try again.',
    },
  },
  onboarding: {
    family: {
      title: 'Your family',
    },
    student: {
      title: 'First student',
    },
  },
  studentMode: {
    pickProfile: 'Who is going to study?',
  },
  placeholder: {
    body: 'This screen is built in its own task.',
  },
  shell: {
    studentPreview: 'Open student mode (development)',
  },
};
