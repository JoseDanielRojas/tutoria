import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';

import { OnboardingProgress, type OnboardingStep } from './OnboardingProgress';
import { nightSky } from '@/theme/effects';

export interface OnboardingFrameProps {
  /** Onboarding step for the progress track; omitted when the same form opens outside onboarding. */
  step?: OnboardingStep;
  title: string;
  body?: string;
  children: ReactNode;
  onContinue: () => void;
  /** Defaults to "Continuar". */
  continueLabel?: string;
  continueLoading?: boolean;
  /** Never-Dim-Text: a disabled "Continuar" moves to the Track Navy fill (Button). */
  continueDisabled?: boolean;
  /** A submit error, shown right above "Continuar" where the guardian is looking. */
  footerNotice?: ReactNode;
  /** Omitted on the family step: the account step before it cannot be redone. */
  onBack?: () => void;
}

/** One onboarding step per screen: track, title, content, then "Continuar" (M01 design). */
export function OnboardingFrame({
  step,
  title,
  body,
  children,
  onContinue,
  continueLabel,
  continueLoading = false,
  continueDisabled = false,
  footerNotice,
  onBack,
}: OnboardingFrameProps) {
  const { t } = useTranslation();
  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="grow px-s4 pb-s6 pt-s4"
        >
          <View className="w-full grow gap-s5 tablet:mx-auto tablet:w-[480px]">
            {step ? <OnboardingProgress current={step} /> : null}
            <View className="gap-s2">
              <Text accessibilityRole="header" className="font-display text-title text-text">
                {title}
              </Text>
              {body ? <Text className="font-sans text-body text-text-2">{body}</Text> : null}
            </View>
            {children}
            <View className="mt-auto gap-s3 pt-s4">
              {footerNotice}
              <Button
                label={continueLabel ?? t('onboarding.continue')}
                onPress={onContinue}
                loading={continueLoading}
                disabled={continueDisabled}
              />
              {onBack ? (
                <Button variant="text" label={t('onboarding.back')} onPress={onBack} />
              ) : null}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
