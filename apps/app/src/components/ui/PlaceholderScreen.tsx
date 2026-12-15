import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { nightSky } from '@/theme/effects';

/**
 * Shell placeholder: a real title from i18n and a note that the screen is built in its own task.
 * `children` render above the note, for the parts of the screen that already exist.
 */
export function PlaceholderScreen({
  titleKey,
  action,
  children,
}: {
  titleKey: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-ground" style={nightSky}>
      <ScrollView contentContainerClassName="gap-s3 px-s4 py-s5 tablet:px-s5">
        <View className="flex-row items-center justify-between gap-s3">
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {t(titleKey)}
          </Text>
          {action}
        </View>
        {children}
        <Text className="font-sans text-body text-text-2">{t('placeholder.body')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
