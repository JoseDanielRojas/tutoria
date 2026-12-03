import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useGuard } from '@/features/guard/RouteGuard';
import { deviceModelName, devicePlatform } from '@/features/student-mode/device-info';
import { StudentModeSetup } from '@/features/student-mode/StudentModeSetup';

// Student mode setup on this device: guardian PIN, pairing and secure storage (M01-R09, M01-R10).
// Opened from the done screen (M01-R06) and the setup checklist (M01-R07).
export default function SetupGuardianPin() {
  const { t } = useTranslation();
  const router = useRouter();
  const { refresh } = useGuard();
  const [platform] = useState(devicePlatform);
  const [defaultName] = useState(
    () => deviceModelName() ?? t(`studentModeSetup.deviceName.fallback.${platform}`),
  );
  return (
    <StudentModeSetup
      platform={platform}
      defaultDeviceName={defaultName}
      // The guard sees the stored secret and sends this device to the student picker.
      onPaired={refresh}
      onCancel={() => (router.canGoBack() ? router.back() : router.replace('/guardian'))}
    />
  );
}
