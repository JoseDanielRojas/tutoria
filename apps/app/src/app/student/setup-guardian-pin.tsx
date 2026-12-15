import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useGuard } from '@/features/guard/RouteGuard';
import { devicePairingStore } from '@/features/student-mode/device-secret';
import { deviceModelName, devicePlatform } from '@/features/student-mode/device-info';
import { lockGuardianMode } from '@/features/student-mode/guardian-unlock';
import { StudentModeSetup } from '@/features/student-mode/StudentModeSetup';
import { nightSky } from '@/theme/effects';

// Student mode setup on this device: guardian PIN, pairing and secure storage (M01-R09, M01-R10).
// Opened from the done screen (M01-R06) and the setup checklist (M01-R07). A device that is still
// paired after the guardian exit (M01-R13) is only locked again, never paired a second time.
export default function SetupGuardianPin() {
  const { t } = useTranslation();
  const router = useRouter();
  const { refresh } = useGuard();
  const [paired, setPaired] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    void devicePairingStore
      .load()
      .catch(() => null)
      .then((pairing) => {
        if (!active) return;
        setPaired(pairing !== null);
        if (pairing) {
          // The guard sees the locked device and opens the student picker.
          lockGuardianMode();
          void refresh();
        }
      });
    return () => {
      active = false;
    };
  }, [refresh]);
  const [platform] = useState(devicePlatform);
  const [defaultName] = useState(
    () => deviceModelName() ?? t(`studentModeSetup.deviceName.fallback.${platform}`),
  );
  if (paired !== false) return <View className="flex-1 bg-ground" style={nightSky} />;
  return (
    <StudentModeSetup
      platform={platform}
      defaultDeviceName={defaultName}
      // The guard sees the stored secret and sends this device to the student picker.
      onPaired={() => {
        lockGuardianMode();
        void refresh();
      }}
      onCancel={() => (router.canGoBack() ? router.back() : router.replace('/guardian'))}
    />
  );
}
