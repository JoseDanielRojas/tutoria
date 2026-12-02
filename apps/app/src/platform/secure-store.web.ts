import type { SecureKV } from './chunked-storage';

/**
 * Interim web strategy (apps/CLAUDE.md §15, "Token storage on web"): `sessionStorage`, never
 * `localStorage`. It survives reloads and OAuth redirects in the same tab and is cleared when the
 * tab closes. Open decision: a magic link opened in a new tab cannot finish sign-in, because the
 * PKCE verifier lives in the original tab.
 */
function storage(): Storage | null {
  return typeof window === 'undefined' ? null : window.sessionStorage;
}

export type { SecureKV };
export const secureStore: SecureKV = {
  getItem: async (key) => storage()?.getItem(key) ?? null,
  setItem: async (key, value) => storage()?.setItem(key, value),
  removeItem: async (key) => storage()?.removeItem(key),
};
