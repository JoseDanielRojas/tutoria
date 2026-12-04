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
  /** The stored session, or `null` when there is none or it cannot be read. */
  load(): Promise<StudentSession | null>;
  save(session: StudentSession): Promise<void>;
  /** When the guardian takes the device back (M01-R13): no student stays signed in. */
  clear(): Promise<void>;
}

/** The fields a stored or refreshed session must have; anything else is not a session. */
export function toStudentSession(value: unknown): StudentSession | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const keys = [
    'studentId',
    'accessToken',
    'accessTokenExpiresAt',
    'refreshToken',
    'refreshTokenExpiresAt',
  ] as const;
  if (!keys.every((k) => typeof v[k] === 'string' && v[k] !== '')) return null;
  return {
    studentId: v.studentId as string,
    accessToken: v.accessToken as string,
    accessTokenExpiresAt: v.accessTokenExpiresAt as string,
    refreshToken: v.refreshToken as string,
    refreshTokenExpiresAt: v.refreshTokenExpiresAt as string,
  };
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
