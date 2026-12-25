import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Wordmark } from '@/components/ui/Wordmark';

// Shell version of the welcome screen (M01 task 2 builds sign-up / sign-in).
export default function Welcome() {
  const { t } = useTranslation();
  return (
    <SafeAreaView className="flex-1 bg-ground">
      <View className="flex-1 justify-end gap-s5 px-s4 pb-s6 tablet:mx-auto tablet:w-[480px] tablet:justify-center">
        <Wordmark size="hero" />
        <View className="gap-s2">
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {t('auth.welcomeTitle')}
          </Text>
          <Text className="text-body text-text-2">{t('auth.welcomeBody')}</Text>
        </View>
        <View className="gap-s3">
          <Link href="/guardian" asChild>
            <Pressable
              accessibilityRole="button"
              className="min-h-[60px] items-center justify-center rounded-control bg-accent active:bg-accent-press"
            >
              <Text className="font-display text-action text-on-accent">
                {t('auth.createAccount')}
              </Text>
            </Pressable>
          </Link>
          <Link href="/guardian" asChild>
            <Pressable
              accessibilityRole="button"
              className="min-h-tap items-center justify-center rounded-full border-2 border-line"
            >
              <Text className="text-secondary font-semibold text-text">
                {t('auth.haveAccount')}
              </Text>
            </Pressable>
          </Link>
          {__DEV__ ? (
            <Link href="/student" asChild>
              <Pressable accessibilityRole="link" className="min-h-tap items-center justify-center">
                <Text className="text-caption text-text-2">{t('shell.studentPreview')}</Text>
              </Pressable>
            </Link>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}
