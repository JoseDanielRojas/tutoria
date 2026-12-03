import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { FullScreenState } from '@/components/ui/FullScreenState';

// `CONSENT_REQUIRED` on a device in student mode (M01-R16): the student is asked to tell the
// guardian, without saying which consent is missing. Another student of the family may still
// study, so the one action goes back to the profile picker.
export default function StudentBlocked() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <FullScreenState
      title={t('studentBlocked.title')}
      body={t('studentBlocked.body')}
      action={{
        label: t('studentBlocked.action'),
        onPress: () => router.replace('/student/pick-profile'),
      }}
    />
  );
}
