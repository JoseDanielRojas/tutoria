// Order of the social sign-in buttons. iOS shows Apple first (`auth-providers.ios.ts`).
export type OAuthProvider = 'google' | 'apple';
export const AUTH_PROVIDERS: readonly OAuthProvider[] = ['google', 'apple'];
