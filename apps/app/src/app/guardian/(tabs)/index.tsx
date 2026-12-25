import { Link } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';

import { guardianSettings } from '@/components/nav/nav-items';
import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';
import { colors } from '@/theme/tokens';

// On phones Ajustes is reached from here (it is not a tab); on the web rail it also sits at the foot.
export default function GuardianHome() {
  const { t } = useTranslation();
  return (
    <PlaceholderScreen
      titleKey="nav.guardian.home"
      action={
        <Link href="/guardian/settings" asChild>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(guardianSettings.labelKey)}
            className="h-tap w-tap items-center justify-center rounded-full"
          >
            <SymbolView
              name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
              size={24}
              tintColor={colors['text-2']}
            />
          </Pressable>
        </Link>
      }
    />
  );
}
