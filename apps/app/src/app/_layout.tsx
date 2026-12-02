import '../global.css';

import {
  BarlowCondensed_600SemiBold,
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/barlow-condensed';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { RouteGuard } from '@/features/guard/RouteGuard';
import { i18n } from '@/lib/i18n';
import { initMonitoring } from '@/lib/sentry';
import { colors } from '@/theme/tokens';

initMonitoring();
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Barlow Condensed ships inside the app bundle (no system fallback in production, DESIGN.md).
  const [loaded, error] = useFonts({
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
    BarlowCondensed_800ExtraBold,
  });

  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <I18nextProvider i18n={i18n}>
      <AuthProvider>
        <SafeAreaProvider>
          <StatusBar style="light" />
          <RouteGuard>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.ground },
              }}
            />
          </RouteGuard>
        </SafeAreaProvider>
      </AuthProvider>
    </I18nextProvider>
  );
}
