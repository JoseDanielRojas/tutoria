import { StudentSessionResponse } from '@tutoria/contracts';

import { secureStore, type SecureKV } from '@/platform/secure-store';

/** `StudentSessionResponse` (BE-AUTH-05): what the API returns and the device stores. */
export type StudentSession = StudentSessionResponse;

/** Where the student tokens live. Task 1's API client reads and rotates them (BE-AUTH-06). */
export const STUDENT_SESSION_KEY = 'tutoria.student-session';

export interface StudentSessionStore {
  /** The stored session, or `null` when there is none or it cannot be read. */
  load(): Promise<StudentSession | null>;
  save(session: StudentSession): Promise<void>;
  /** When the guardian takes the device back (M01-R13): no student stays signed in. */
  clear(): Promise<void>;
}

/** A stored or refreshed session, parsed with the contract; anything else is not a session. */
export function toStudentSession(value: unknown): StudentSession | null {
  const parsed = StudentSessionResponse.safeParse(value);
  if (!parsed.success) return null;
  // Empty tokens cannot authenticate anything.
  return parsed.data.accessToken && parsed.data.refreshToken ? parsed.data : null;
}

/** Tokens go only through the secure-store adapter, like the device secret (M01-R10). */
export function createStudentSessionStore(kv: SecureKV = secureStore): StudentSessionStore {
  return {
    async load() {
      const raw = await kv.getItem(STUDENT_SESSION_KEY);
      if (!raw) return null;
      try {
        return toStudentSession(JSON.parse(raw));
      } catch {
        return null;
      }
    },
    save: (session) => kv.setItem(STUDENT_SESSION_KEY, JSON.stringify(session)),
    clear: () => kv.removeItem(STUDENT_SESSION_KEY),
  };
}

export const studentSessionStore = createStudentSessionStore();
