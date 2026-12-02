import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { AuthApi } from './auth-api';
import { createSupabase, supabaseAuth } from './supabase-auth';

const AuthContext = createContext<AuthApi | null>(null);

/** Provides the guardian `AuthApi`. Tests pass `api`; the app builds the Supabase one. */
export function AuthProvider({ api, children }: { api?: AuthApi; children: ReactNode }) {
  const value = useMemo(() => api ?? supabaseAuth(createSupabase()), [api]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthApi(): AuthApi {
  const api = useContext(AuthContext);
  if (!api) throw new Error('useAuthApi must be used inside <AuthProvider>');
  return api;
}
