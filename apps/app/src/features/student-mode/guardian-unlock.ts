// Guardian mode opened on a device that stays paired (M01-R13). Memory only: closing the app (or
// reloading the web tab) locks it again, so the device always starts in student mode. The device
// secret is kept; turning student mode on again only locks, it never pairs a second time.
let unlocked = false;

/** After the guardian PIN was verified, or after a full guardian sign-in. */
export function unlockGuardianMode(): void {
  unlocked = true;
}

/** Back to student mode on this device. */
export function lockGuardianMode(): void {
  unlocked = false;
}

export function isGuardianUnlocked(): boolean {
  return unlocked;
}
