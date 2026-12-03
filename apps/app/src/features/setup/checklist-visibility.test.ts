import AsyncStorage from '@react-native-async-storage/async-storage';

import { CHECKLIST_HIDDEN_KEY, createChecklistVisibilityStore } from './checklist-visibility';

describe('M01-R07 setup checklist "Ocultar" flag', () => {
  const store = createChecklistVisibilityStore(AsyncStorage);
  beforeEach(() => AsyncStorage.clear());

  it('M01-R07 starts visible, hides, and reopens from Ajustes', async () => {
    expect(await store.isHidden()).toBe(false);
    await store.setHidden(true);
    expect(await store.isHidden()).toBe(true);
    await store.setHidden(false);
    expect(await store.isHidden()).toBe(false);
    expect(await AsyncStorage.getItem(CHECKLIST_HIDDEN_KEY)).toBeNull();
  });
});
