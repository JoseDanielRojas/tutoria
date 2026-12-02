import type { OAuthProvider } from './auth-providers';

// App Store guideline 4.8: Sign in with Apple is offered, and listed first on iOS (M01-R01).
export type { OAuthProvider };
export const AUTH_PROVIDERS: readonly OAuthProvider[] = ['apple', 'google'];
