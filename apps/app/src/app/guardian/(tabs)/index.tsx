import { Link, useFocusEffect, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { guardianSettings } from '@/components/nav/nav-items';
import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';
import { useGuard } from '@/features/guard/RouteGuard';
import { GuardianSetup } from '@/features/setup/GuardianSetup';
import { StudentModeReturn } from '@/features/student-mode/StudentModeReturn';
import { colors } from '@/theme/tokens';

// On phones Ajustes is reached from here (it is not a tab); on the web rail it also sits at the foot.
// The setup checklist (M01-R07) sits above the home rows, which arrive with their own tasks. On a
// paired device opened with the guardian PIN, a card leads back to student mode (M01-R13).
export default function GuardianHome() {
  const { t } = useTranslation();
  const router = useRouter();
  const { refresh } = useGuard();
  const [refreshKey, setRefreshKey] = useState(0);
  // Coming back from a setup flow reloads the checklist states (M01-AC04).
  useFocusEffect(useCallback(() => setRefreshKey((key) => key + 1), []));
  return (
    <PlaceholderScreen
      titleKey="nav.guardian.home"
      action={
        <Link href="/guardian/settings" asChild>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(guardianSettings.labelKey)}
            className="min-h-tap min-w-tap items-center justify-center rounded-full"
          >
            <SymbolView
              name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
              size={24}
              tintColor={colors['text-2']}
            />
          </Pressable>
        </Link>
      }
    >
      <View className="gap-s5">
        {/* Locked again, the guard sends the device to the profile picker. */}
        <StudentModeReturn refreshKey={refreshKey} onLocked={() => void refresh()} />
        <GuardianSetup refreshKey={refreshKey} onNavigate={(href) => router.push(href)} />
      </View>
    </PlaceholderScreen>
  );
}
