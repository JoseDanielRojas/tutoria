import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';

import { useGuard } from '@/features/guard/RouteGuard';
import { AddStudent } from '@/features/students/AddStudent';
import { rememberCreatedStudent } from '@/features/students/created-student';

// Onboarding step 4 (M01-R05). No "Atrás": the family exists now, so the earlier steps are done.
export default function OnboardingStudent() {
  const { t } = useTranslation();
  const router = useRouter();
  const { refresh } = useGuard();
  return (
    <AddStudent
      step="student"
      title={t('onboarding.student.title')}
      body={t('onboarding.student.body')}
      onCreated={(student) => {
        rememberCreatedStudent(student);
        router.replace('/onboarding/done');
        void refresh();
      }}
      openDocument={(url) => void WebBrowser.openBrowserAsync(url)}
    />
  );
}
