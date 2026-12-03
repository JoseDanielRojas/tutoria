import * as Device from 'expo-device';
import { Platform } from 'react-native';

import type { DevicePlatform } from './student-mode-api';

/** The platform sent with `POST /v1/devices`. */
export function devicePlatform(): DevicePlatform {
  return Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
}

/** The model name to prefill the device name ("iPhone 15"), or null when the OS does not say. */
export function deviceModelName(): string | null {
  return Device.modelName?.trim() || null;
}
