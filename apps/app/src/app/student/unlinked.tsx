import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { FullScreenState } from '@/components/ui/FullScreenState';

// After `DEVICE_REVOKED` (M01-R14): the device secret, the student tokens and the guardian session
// on this device are gone, so the screen shows no student data. The one way back is the
// guardian's sign-in; student mode is turned on again from guardian mode.
export default function Unlinked() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <FullScreenState
      title={t('unlinked.title')}
      body={t('unlinked.body')}
      action={{ label: t('unlinked.action'), onPress: () => router.replace('/sign-in') }}
    />
  );
}
