import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from './Button';
import { nightSky } from '@/theme/effects';

export interface SettingsFrameProps {
  title: string;
  body?: string;
  /** Omitted on the Ajustes home, which the navigation reaches directly. */
  onBack?: () => void;
  children: ReactNode;
}

/** An Ajustes screen (M01-R15): "Volver", the title, a short line and the content. */
export function SettingsFrame({ title, body, onBack, children }: SettingsFrameProps) {
  const { t } = useTranslation();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-ground" style={nightSky}>
      <ScrollView contentContainerClassName="px-s4 pb-s6 pt-s4 tablet:px-s5">
        <View className="w-full gap-s5 tablet:mx-auto tablet:w-[560px]">
          {onBack ? (
            <View className="self-start">
              <Button variant="text" label={t('common.back')} onPress={onBack} />
            </View>
          ) : null}
          <View className="gap-s2">
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {title}
            </Text>
            {body ? <Text className="font-sans text-body text-text-2">{body}</Text> : null}
          </View>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
