import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { AVATAR_IDS, type AvatarId } from '@/features/students/students-api';
import { useReduceMotion } from '@/lib/use-reduce-motion';
import { colors } from '@/theme/tokens';

import { StudentAvatar } from './StudentAvatar';

/**
 * `AvatarGrid` (M01 design): the illustrated set, 3 columns on phones and 6 on tablets. The
 * selected tile lifts with a 3px mint `focus` ring and a check (Lift-Not-Line); no rise under Reduce Motion.
 */
export function AvatarGrid({
  label,
  selected,
  onSelect,
  error,
}: {
  label: string;
  selected: AvatarId | null;
  onSelect: (avatar: AvatarId) => void;
  error?: string | undefined;
}) {
  const { t } = useTranslation();
  const reduceMotion = useReduceMotion();
  return (
    <View className="gap-s2">
      <Text accessibilityRole="header" className="text-secondary font-sans-semibold text-text">
        {label}
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        className="-m-s1 flex-row flex-wrap"
      >
        {AVATAR_IDS.map((id, index) => {
          const on = id === selected;
          return (
            <View key={id} className="w-1/3 p-s1 pt-s2 tablet:w-1/6">
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={t('studentForm.avatar.option', { number: index + 1 })}
                accessibilityState={{ checked: on }}
                onPress={() => onSelect(id)}
                className={`aspect-square items-center justify-center rounded-card ${
                  on
                    ? `border-[3px] border-focus bg-surface-3 ${reduceMotion ? '' : '-translate-y-1'}`
                    : 'border-[3px] border-transparent bg-surface-2'
                }`}
              >
                <StudentAvatar avatar={id} iconSize={36} className="h-3/4 w-3/4" />
                {on ? (
                  <View className="absolute right-s1 top-s1 h-[24px] w-[24px] items-center justify-center rounded-full bg-focus">
                    <SymbolView
                      name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                      size={16}
                      tintColor={colors['on-focus']}
                    />
                  </View>
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" className="font-sans text-caption text-text">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
