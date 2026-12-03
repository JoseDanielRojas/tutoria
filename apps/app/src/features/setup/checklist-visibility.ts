import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Whether the guardian hid the setup checklist with "Ocultar" (M01-R07). A local flag per
 * device, as the M01 design says; it holds nothing personal, so plain local storage is fine.
 * Ajustes > "Configuración inicial" clears it.
 */
export interface ChecklistVisibilityStore {
  isHidden(): Promise<boolean>;
  setHidden(hidden: boolean): Promise<void>;
}

interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const CHECKLIST_HIDDEN_KEY = 'tutoria.guardian.setup-checklist-hidden';

export function createChecklistVisibilityStore(storage: KeyValue): ChecklistVisibilityStore {
  return {
    async isHidden() {
      return (await storage.getItem(CHECKLIST_HIDDEN_KEY)) === '1';
    },
    async setHidden(hidden) {
      if (hidden) await storage.setItem(CHECKLIST_HIDDEN_KEY, '1');
      else await storage.removeItem(CHECKLIST_HIDDEN_KEY);
    },
  };
}

export const checklistVisibilityStore = createChecklistVisibilityStore(AsyncStorage);
