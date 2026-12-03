import { secureStore, type SecureKV } from '@/platform/secure-store';

/**
 * Why the guardian must sign in again on a device in student mode (M01-R13):
 * - `forgot`: "Olvidé mi PIN" on the exit pad;
 * - `locked`: `PIN_LOCKED` on the exit pad (the 5th wrong attempt);
 * - `session`: the guardian session is gone (`UNAUTHORIZED` on the exit pad);
 * - `recentAuth`: `RECENT_AUTH_REQUIRED` while setting the new PIN (the sign-in is older than 5 min).
 */
export type ReauthReason = 'forgot' | 'locked' | 'session' | 'recentAuth';

/** Where the guardian goes after signing in again: a new PIN, or the home for `session`. */
export function needsNewPin(reason: ReauthReason): boolean {
  return reason !== 'session';
}

const REASONS: readonly ReauthReason[] = ['forgot', 'locked', 'session', 'recentAuth'];

/** A known reason, or `null` (for the `reason` route param). */
export function toReauthReason(value: unknown): ReauthReason | null {
  return REASONS.find((known) => known === value) ?? null;
}

/**
 * The pending re-auth, kept in the secure store so a magic link or a web OAuth redirect that comes
 * back on `/callback` (a fresh mount, maybe after an app restart) still opens the new-PIN screen.
 */
export const REAUTH_INTENT_KEY = 'tutoria.guardian-reauth';
/** A mark older than this is ignored: a late link opens the normal flow instead. */
export const REAUTH_INTENT_TTL_MS = 15 * 60 * 1000;

export interface ReauthIntentStore {
  mark(reason: ReauthReason): Promise<void>;
  /** Reads the mark without removing it; `null` when there is none, it is unreadable or expired. */
  peek(): Promise<ReauthReason | null>;
  /** Reads and removes the mark, once the sign-in succeeded. */
  take(): Promise<ReauthReason | null>;
  clear(): Promise<void>;
}

export function createReauthIntentStore(
  kv: SecureKV = secureStore,
  now: () => number = Date.now,
): ReauthIntentStore {
  const read = async (): Promise<ReauthReason | null> => {
    const raw = await kv.getItem(REAUTH_INTENT_KEY);
    if (raw === null) return null;
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== 'object' || value === null) return null;
      const { reason, at } = value as { reason?: unknown; at?: unknown };
      if (typeof at !== 'number') return null;
      const age = now() - at;
      return age < 0 || age > REAUTH_INTENT_TTL_MS ? null : toReauthReason(reason);
    } catch {
      return null;
    }
  };
  return {
    mark: (reason) => kv.setItem(REAUTH_INTENT_KEY, JSON.stringify({ reason, at: now() })),
    peek: read,
    async take() {
      const reason = await read();
      await kv.removeItem(REAUTH_INTENT_KEY);
      return reason;
    },
    clear: () => kv.removeItem(REAUTH_INTENT_KEY),
  };
}

export const reauthIntentStore = createReauthIntentStore();
