import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';

// Materias is built in FE-STU-02; its "Subir material" entry already exists (M03-R16).
export default function StudentSubjects() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <PlaceholderScreen
      titleKey="nav.student.subjects"
      action={
        <Button
          label={t('materials.upload')}
          onPress={() => router.push('/student/material/new')}
        />
      }
    />
  );
}
