import {
  createStudentSessionStore,
  STUDENT_SESSION_KEY,
  type StudentSession,
} from './student-session';

const SESSION: StudentSession = {
  studentId: '7d0c3f2a-1b2c-4d5e-8f90-a1b2c3d4e5f6',
  accessToken: 'a',
  accessTokenExpiresAt: '2026-12-03T12:15:00Z',
  refreshToken: 'r',
  refreshTokenExpiresAt: '2027-01-03T12:00:00Z',
};

function memoryKv(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
}

describe('M01-R20 student session store', () => {
  it('loads what it saved', async () => {
    const store = createStudentSessionStore(memoryKv());
    await store.save(SESSION);
    await expect(store.load()).resolves.toEqual(SESSION);
    await store.clear();
    await expect(store.load()).resolves.toBeNull();
  });

  it('treats unreadable or partial data as no session', async () => {
    await expect(
      createStudentSessionStore(memoryKv({ [STUDENT_SESSION_KEY]: '{' })).load(),
    ).resolves.toBeNull();
    const partial = JSON.stringify({ ...SESSION, refreshToken: '' });
    await expect(
      createStudentSessionStore(memoryKv({ [STUDENT_SESSION_KEY]: partial })).load(),
    ).resolves.toBeNull();
  });
});
