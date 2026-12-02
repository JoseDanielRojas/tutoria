import AsyncStorage from '@react-native-async-storage/async-storage';

import { isOfferedTimezone, type TimezoneId } from './timezones';

/**
 * The family step's draft, kept on the device until `POST /v1/onboarding` succeeds (M01 design,
 * Onboarding). It holds no secret and nothing about a student, so plain local storage is allowed
 * (apps/CLAUDE.md: only tokens and secrets must go through secure-store).
 */
export interface FamilyDraft {
  familyName: string;
  timezone: TimezoneId;
}

export interface DraftStore {
  load(): Promise<FamilyDraft | null>;
  save(draft: FamilyDraft): Promise<void>;
  /** Task 5 calls this once the consents call has created the family. */
  clear(): Promise<void>;
}

interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const FAMILY_DRAFT_KEY = 'tutoria.onboarding.family-draft';
const MAX_NAME = 80;

/** Reads a stored draft defensively: anything unexpected is treated as no draft. */
export function parseFamilyDraft(raw: string | null): FamilyDraft | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { familyName, timezone } = value as Record<string, unknown>;
    if (typeof familyName !== 'string' || !isOfferedTimezone(timezone)) return null;
    return { familyName: familyName.slice(0, MAX_NAME), timezone };
  } catch {
    return null;
  }
}

export function createDraftStore(storage: KeyValue): DraftStore {
  return {
    async load() {
      return parseFamilyDraft(await storage.getItem(FAMILY_DRAFT_KEY));
    },
    async save(draft) {
      await storage.setItem(FAMILY_DRAFT_KEY, JSON.stringify(draft));
    },
    async clear() {
      await storage.removeItem(FAMILY_DRAFT_KEY);
    },
  };
}

export const familyDraftStore = createDraftStore(AsyncStorage);
