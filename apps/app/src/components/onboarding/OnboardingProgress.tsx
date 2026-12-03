import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

/** The four onboarding steps, in order (M01-R02). */
export const ONBOARDING_STEPS = ['account', 'family', 'consents', 'student'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

type StepState = 'done' | 'current' | 'next';

function stepState(i: number, current: number): StepState {
  if (i < current) return 'done';
  return i === current ? 'current' : 'next';
}

/**
 * Four-segment step track (M01 design): `progress` mint for done steps, white for the current
 * one, Track Navy for the rest. Done steps also carry a check, so mint never stands alone (X01-R02).
 */
export function OnboardingProgress({ current }: { current: OnboardingStep }) {
  const { t } = useTranslation();
  const index = ONBOARDING_STEPS.indexOf(current);
  const total = ONBOARDING_STEPS.length;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('onboarding.progress', {
        current: index + 1,
        total,
        step: t(`onboarding.steps.${current}`),
      })}
      accessibilityValue={{ min: 1, max: total, now: index + 1 }}
      className="flex-row gap-s2"
    >
      {ONBOARDING_STEPS.map((step, i) => {
        const state = stepState(i, index);
        return (
          <View key={step} className="flex-1 gap-s1" testID={`onboarding-step-${step}-${state}`}>
            <View
              className={`h-[6px] rounded-full ${
                state === 'done' ? 'bg-progress' : state === 'current' ? 'bg-text' : 'bg-surface-3'
              }`}
            />
            <View className="flex-row items-center gap-s1">
              {state === 'done' ? (
                <SymbolView
                  name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                  size={14}
                  tintColor={colors.progress}
                />
              ) : null}
              <Text
                numberOfLines={1}
                className={`shrink text-caption ${
                  state === 'next' ? 'text-text-2' : 'font-sans-semibold text-text'
                }`}
              >
                {t(`onboarding.steps.${step}`)}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
