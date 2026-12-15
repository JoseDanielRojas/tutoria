import '../global.css';

import { BarlowCondensed_800ExtraBold } from '@expo-google-fonts/barlow-condensed';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { bindAppFocus, createAppQueryClient } from '@/api/query-client';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { RouteGuard } from '@/features/guard/RouteGuard';
import { i18n } from '@/lib/i18n';
import { initMonitoring } from '@/lib/sentry';
import { LevelThemeProvider } from '@/theme/LevelThemeProvider';
import { colors } from '@/theme/tokens';

initMonitoring();
void SplashScreen.preventAutoHideAsync();

// One server-state cache for the app's lifetime (FE-X-02); refetches on return to foreground.
const queryClient = createAppQueryClient();
bindAppFocus();

export default function RootLayout() {
  // Both faces ship inside the app bundle (X01-R03): Plus Jakarta Sans for UI and reading text,
  // Barlow Condensed 800 for cinematic titles only.
  const [loaded, error] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    BarlowCondensed_800ExtraBold,
  });

  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <SafeAreaProvider>
            <StatusBar style="light" />
            {/* Guardian surfaces use the secondary density; the student area sets its own level. */}
            <LevelThemeProvider level="secondary">
              <RouteGuard>
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.ground },
                  }}
                />
              </RouteGuard>
            </LevelThemeProvider>
          </SafeAreaProvider>
        </AuthProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
