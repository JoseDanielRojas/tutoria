import { View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from './Button';
import { nightSky } from '@/theme/effects';

export interface FullScreenStateProps {
  title: string;
  body: string;
  /** The one way forward (M01 design: calm full-screen states with one action). */
  action: { label: string; onPress: () => void };
}

/**
 * A calm full-screen state that replaces the whole screen: the unlinked device (M01-R14) and the
 * student blocked by a missing consent (M01-R16). It shows no student data.
 */
export function FullScreenState({ title, body, action }: FullScreenStateProps) {
  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 justify-center px-s4 tablet:items-center">
        <View className="w-full gap-s5 tablet:w-[480px]">
          <View className="gap-s3">
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {title}
            </Text>
            <Text className="font-sans text-body text-text-2">{body}</Text>
          </View>
          <Button label={action.label} onPress={action.onPress} />
        </View>
      </View>
    </SafeAreaView>
  );
}
