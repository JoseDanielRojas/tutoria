import type { DeviceStudent } from './student-device-api';

// The student picked on the profile picker, for the PIN screen. Memory only: never the URL (a
// name is personal data) or storage. A reload loses it and the PIN screen goes back to the picker.
let chosen: DeviceStudent | null = null;

export function chooseStudent(student: DeviceStudent): void {
  chosen = student;
}

export function chosenStudent(): DeviceStudent | null {
  return chosen;
}

export function forgetChosenStudent(): void {
  chosen = null;
}
