import { forgetChosenStudent } from './chosen-student';
import { devicePairingStore, type DevicePairingStore } from './device-secret';
import { studentSessionStore, type StudentSessionStore } from './student-session';

/**
 * After `DEVICE_REVOKED` (M01-R14): the device leaves student mode and keeps no student data. It
 * forgets the chosen student, the device pairing and the student tokens. The guardian sign-out is
 * the root guard's part.
 */
export async function leaveRevokedDevice(
  pairing: DevicePairingStore = devicePairingStore,
  session: StudentSessionStore = studentSessionStore,
): Promise<void> {
  forgetChosenStudent();
  // The pairing first: without the secret the guard no longer treats the device as paired.
  await pairing.clear();
  await session.clear();
}
