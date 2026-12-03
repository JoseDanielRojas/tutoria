import { useRouter } from 'expo-router';

import { DeviceList } from '@/features/devices/DeviceList';

// Ajustes > Dispositivos (M01-R15).
export default function GuardianDevices() {
  const router = useRouter();
  return (
    <DeviceList
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/guardian/settings'))}
    />
  );
}
