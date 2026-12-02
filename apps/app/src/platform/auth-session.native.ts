import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import type { AuthSessionResult } from './auth-session.types';

/** Where Supabase sends the browser back after OAuth or a magic link (`tutoria://callback`). */
export function authRedirectUrl(): string {
  return Linking.createURL('/callback');
}

/** Opens the provider page in the system auth browser and waits for the redirect back. */
export async function openAuthSession(url: string): Promise<AuthSessionResult> {
  const result = await WebBrowser.openAuthSessionAsync(url, authRedirectUrl());
  return result.type === 'success' ? { type: 'success', url: result.url } : { type: 'cancel' };
}
