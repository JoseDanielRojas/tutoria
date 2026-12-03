import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';

import { useGuard } from '@/features/guard/RouteGuard';
import { AddStudent } from '@/features/students/AddStudent';

// Add another student (M01-R19): the onboarding form and consents, without the progress track.
// Home (task 8) and Ajustes (task 13) link here.
export default function NewStudent() {
  const { t } = useTranslation();
  const router = useRouter();
  const { refresh } = useGuard();
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/guardian'));
  return (
    <AddStudent
      title={t('guardianStudents.new.title')}
      continueLabel={t('guardianStudents.new.save')}
      onCreated={() => {
        void refresh();
        leave();
      }}
      onBack={leave}
      openDocument={(url) => void WebBrowser.openBrowserAsync(url)}
    />
  );
}
