import { Link, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { BrandLockup } from '@/components/brand/BrandLockup';
import { nightSky } from '@/theme/effects';

export default function Welcome() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 justify-end gap-s5 px-s4 pb-s6 tablet:mx-auto tablet:w-[480px] tablet:justify-center">
        <BrandLockup size="hero" />
        <View className="gap-s2">
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {t('auth.welcomeTitle')}
          </Text>
          <Text className="font-sans text-body text-text-2">{t('auth.welcomeBody')}</Text>
        </View>
        <View className="gap-s3">
          <Button label={t('auth.createAccount')} onPress={() => router.push('/sign-up')} />
          <Button
            variant="outline"
            label={t('auth.haveAccount')}
            onPress={() => router.push('/sign-in')}
          />
          {__DEV__ ? (
            <Link href="/student" asChild>
              <Pressable accessibilityRole="link" className="min-h-tap items-center justify-center">
                <Text className="font-sans text-caption text-text-2">
                  {t('shell.studentPreview')}
                </Text>
              </Pressable>
            </Link>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}
