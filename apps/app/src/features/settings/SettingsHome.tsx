import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ListRow } from '@/components/ui/ListRow';
import { SettingsFrame } from '@/components/ui/SettingsFrame';
import {
  checklistVisibilityStore,
  type ChecklistVisibilityStore,
} from '@/features/setup/checklist-visibility';

export interface SettingsHomeProps {
  onNavigate: (href: Href) => void;
  store?: ChecklistVisibilityStore;
}

/**
 * Ajustes (M01-R15), a grouped list. M01 task 13 lands in parts: devices, consents and the initial
 * setup here; the students list and the guardian PIN change follow in their own PRs. "Agregar
 * estudiante" reaches the same add-student flow as the home (M01-R19).
 */
export function SettingsHome({ onNavigate, store = checklistVisibilityStore }: SettingsHomeProps) {
  const { t } = useTranslation();
  return (
    <SettingsFrame title={t('nav.guardian.settings')}>
      <View className="gap-s1 rounded-card bg-surface-1 p-s2">
        <ListRow
          label={t('guardianSettings.addStudent')}
          icon={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
          onPress={() => onNavigate('/guardian/students/new')}
        />
        <ListRow
          label={t('guardianSettings.devices')}
          hint={t('guardianSettings.devicesHint')}
          icon={{ ios: 'ipad.and.iphone', android: 'devices', web: 'devices' }}
          onPress={() => onNavigate('/guardian/settings/devices')}
        />
        <ListRow
          label={t('guardianSettings.consents')}
          hint={t('guardianSettings.consentsHint')}
          icon={{ ios: 'checkmark.shield', android: 'verified_user', web: 'verified_user' }}
          onPress={() => onNavigate('/guardian/settings/consents')}
        />
      </View>
      <View className="gap-s1 rounded-card bg-surface-1 p-s2">
        <ListRow
          label={t('guardianSettings.setup')}
          hint={t('guardianSettings.setupHint')}
          icon={{ ios: 'checklist', android: 'checklist', web: 'checklist' }}
          onPress={() => {
            // Shown again even if storage fails: the flag only hides a panel.
            void store
              .setHidden(false)
              .catch(() => undefined)
              .then(() => onNavigate('/guardian'));
          }}
        />
      </View>
    </SettingsFrame>
  );
}
