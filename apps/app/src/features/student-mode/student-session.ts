import { secureStore, type SecureKV } from '@/platform/secure-store';

/** `StudentSessionResponse` in the contract (#8). */
export interface StudentSession {
  studentId: string;
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

/** Where the student tokens live. Task 1's API client reads and rotates them (BE-AUTH-06). */
export const STUDENT_SESSION_KEY = 'tutoria.student-session';

export interface StudentSessionStore {
  save(session: StudentSession): Promise<void>;
  /** When the guardian takes the device back (M01-R13): no student stays signed in. */
  clear(): Promise<void>;
}

/** Tokens go only through the secure-store adapter, like the device secret (M01-R10). */
export function createStudentSessionStore(kv: SecureKV = secureStore): StudentSessionStore {
  return {
    save: (session) => kv.setItem(STUDENT_SESSION_KEY, JSON.stringify(session)),
    clear: () => kv.removeItem(STUDENT_SESSION_KEY),
  };
}

export const studentSessionStore = createStudentSessionStore();
