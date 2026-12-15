import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Checkbox } from '@/components/ui/Checkbox';
import { card } from '@/theme/effects';

export interface ConsentCardProps {
  title: string;
  version: string;
  summary: string;
  acceptLabel: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  onReadFull: () => void;
}

/**
 * One consent, on its own card (M01-R04): title, version chip, plain-language summary, a link to
 * the full text and a separate checkbox that starts unchecked (the parent owns the state).
 */
export function ConsentCard({
  title,
  version,
  summary,
  acceptLabel,
  checked,
  onChange,
  onReadFull,
}: ConsentCardProps) {
  const { t } = useTranslation();
  return (
    <View style={card} className="gap-s3 rounded-card bg-surface-1 p-s4">
      <View className="flex-row items-center justify-between gap-s3">
        <Text accessibilityRole="header" className="shrink text-lead font-sans-semibold text-text">
          {title}
        </Text>
        <View className="rounded-full bg-surface-3 px-s2 py-[2px]">
          <Text className="text-caption font-sans-semibold text-text">
            {t('onboarding.consents.version', { version })}
          </Text>
        </View>
      </View>
      <Text className="font-sans text-body text-text-2">{summary}</Text>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${t('onboarding.consents.readFull')}: ${title}`}
        accessibilityHint={t('onboarding.consents.readFullHint')}
        onPress={onReadFull}
        className="min-h-tap justify-center self-start"
      >
        <Text className="text-secondary font-sans-semibold text-text underline">
          {t('onboarding.consents.readFull')}
        </Text>
      </Pressable>
      <View className="h-px bg-line" />
      <Checkbox label={acceptLabel} checked={checked} onChange={onChange} />
    </View>
  );
}
