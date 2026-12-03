import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';
import { checklistVisibilityStore } from '@/features/setup/checklist-visibility';

// Ajustes is M01 task 13. Until then it only carries "Configuración inicial", which reopens the
// setup checklist hidden with "Ocultar" (M01-R07).
export default function GuardianSettings() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <PlaceholderScreen titleKey="nav.guardian.settings">
      <Button
        variant="outline"
        label={t('guardianSettings.setup')}
        accessibilityHint={t('guardianSettings.setupHint')}
        onPress={() => {
          void checklistVisibilityStore.setHidden(false).then(() => router.navigate('/guardian'));
        }}
      />
    </PlaceholderScreen>
  );
}
