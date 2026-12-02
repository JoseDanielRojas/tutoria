import * as SecureStore from 'expo-secure-store';

import { createChunkedStorage, type SecureKV } from './chunked-storage';

// iOS Keychain / Android Keystore. Keys may only contain letters, digits, ".", "-" and "_".
const keychain: SecureKV = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};

export type { SecureKV };
export const secureStore: SecureKV = createChunkedStorage(keychain);
