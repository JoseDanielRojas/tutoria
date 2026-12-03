import type { SecureKV } from '@/platform/secure-store';

import { chooseStudent, chosenStudent } from './chosen-student';
import { createDevicePairingStore, DEVICE_ID_KEY, DEVICE_SECRET_KEY } from './device-secret';
import { leaveRevokedDevice } from './leave-device';
import { createStudentSessionStore, STUDENT_SESSION_KEY } from './student-session';

function memoryKV(): SecureKV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value);
    },
    removeItem: async (key) => {
      data.delete(key);
    },
  };
}

describe('M01-R14 leaving a revoked device', () => {
  it('M01-AC09 keeps no pairing, no student tokens and no chosen student', async () => {
    const kv = memoryKV();
    kv.data.set(DEVICE_ID_KEY, 'd1');
    kv.data.set(DEVICE_SECRET_KEY, 'secret');
    kv.data.set(STUDENT_SESSION_KEY, '{}');
    chooseStudent({ id: 's1', displayName: 'Sofía', avatar: null });

    await leaveRevokedDevice(createDevicePairingStore(kv), createStudentSessionStore(kv));

    expect(kv.data.size).toBe(0);
    expect(chosenStudent()).toBeNull();
  });
});
