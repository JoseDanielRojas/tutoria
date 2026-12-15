import type { Material, MaterialErrorCode } from '@tutoria/contracts';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { nightSky } from '@/theme/effects';
import { colors } from '@/theme/tokens';

/** Plain-language reason per `error` (M03-R15); unknown or missing errors ask to upload again. */
const REASON: Record<MaterialErrorCode, string> = {
  AI_UNAVAILABLE: 'materialFailed.reason.aiUnavailable',
  AI_BUDGET_EXCEEDED: 'materialFailed.reason.aiBudgetExceeded',
  CONSENT_REQUIRED: 'materialFailed.reason.consentRequired',
  UPLOAD_MISSING: 'materialFailed.reason.uploadAgain',
  INTERNAL: 'materialFailed.reason.uploadAgain',
};

export interface MaterialFailedProps {
  material: Pick<Material, 'studentId' | 'subjectId' | 'error'>;
  onBack: () => void;
  onUploadAgain: (material: Pick<Material, 'studentId' | 'subjectId'>) => void;
  onConsents: () => void;
}

/**
 * A failed material, guardian (M03-R15): why, in plain words, and "Subir de nuevo", a new upload
 * for the same student and subject. "Descartar" waits for the discard endpoint (M03-R14, task 11).
 */
export function MaterialFailed({
  material,
  onBack,
  onUploadAgain,
  onConsents,
}: MaterialFailedProps) {
  const { t } = useTranslation();
  const reason = REASON[material.error ?? 'INTERNAL'];
  const consent = material.error === 'CONSENT_REQUIRED';

  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 justify-center px-s4 tablet:items-center">
        <View className="w-full gap-s5 tablet:w-[520px]">
          <View className="gap-s3">
            <SymbolView
              name={{ ios: 'exclamationmark.circle', android: 'error', web: 'error' }}
              size={40}
              tintColor={colors.danger}
              accessibilityElementsHidden
            />
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {t('materialFailed.title')}
            </Text>
          </View>
          <View className="gap-s2">
            <Text className="font-sans text-body text-text">{t(reason)}</Text>
            <Text className="text-secondary font-sans text-text-2">{t('materialFailed.keep')}</Text>
          </View>
          {consent ? <Button label={t('materialFailed.consents')} onPress={onConsents} /> : null}
          <Button
            variant={consent ? 'outline' : 'primary'}
            label={t('materialFailed.uploadAgain')}
            onPress={() =>
              onUploadAgain({ studentId: material.studentId, subjectId: material.subjectId })
            }
          />
          <Button variant="text" label={t('materialFailed.back')} onPress={onBack} />
        </View>
      </View>
    </SafeAreaView>
  );
}
