import type { AvatarId } from './students-api';

/** The student `POST /v1/students` just created, as the done screen shows it (M01-R06). */
export interface CreatedStudent {
  id: string;
  displayName: string;
  avatar: AvatarId;
}

// Kept in memory only: the name is personal data, so it never goes into a route param (the web
// URL) or local storage. A reload loses it, and the done screen then sends the guardian on.
let latest: CreatedStudent | null = null;

export function rememberCreatedStudent(student: CreatedStudent): void {
  latest = student;
}

export function createdStudent(): CreatedStudent | null {
  return latest;
}

export function forgetCreatedStudent(): void {
  latest = null;
}
