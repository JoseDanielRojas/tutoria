import type { MaterialWarning } from '@tutoria/contracts';
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { card } from '@/theme/effects';
import { colors } from '@/theme/tokens';

const MESSAGE: Record<Exclude<MaterialWarning, 'ILLEGIBLE_PAGE'>, string> = {
  PARTIAL_PAGE: 'materialReview.warnings.partial',
  MULTIPLE_TOPICS: 'materialReview.warnings.multipleTopics',
  NOT_SCHOOL_MATERIAL: 'materialReview.warnings.notSchool',
  CONTAINS_PERSONAL_DATA: 'materialReview.warnings.personalData',
};

export interface WarningListProps {
  warnings: readonly MaterialWarning[];
  /** Pages with legibility under 0.5 (M03-R12). */
  blurryPages: readonly number[];
  /** "Volver a tomar" for one page; hidden until retaking exists (M03-R13). */
  onRetake?: ((pageNumber: number) => void) | undefined;
}

function Row({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <View style={card} className="gap-s2 rounded-card p-s3">
      <View className="flex-row gap-s2">
        <SymbolView
          name={{ ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }}
          size={20}
          tintColor={colors.reinforce}
          accessibilityElementsHidden
        />
        <Text className="flex-1 font-sans text-body text-text">{message}</Text>
      </View>
      {children}
    </View>
  );
}

/**
 * Extraction warnings in plain language (M03-R12). A blurry page gets its own message and
 * "Volver a tomar"; none of them blocks confirming.
 */
export function WarningList({ warnings, blurryPages, onRetake }: WarningListProps) {
  const { t } = useTranslation();
  const others = warnings.filter(
    (warning): warning is Exclude<MaterialWarning, 'ILLEGIBLE_PAGE'> =>
      warning !== 'ILLEGIBLE_PAGE',
  );
  const illegibleOnly = warnings.includes('ILLEGIBLE_PAGE') && blurryPages.length === 0;
  if (others.length === 0 && blurryPages.length === 0 && !illegibleOnly) return null;

  return (
    <View className="gap-s2">
      {blurryPages.map((n) => (
        <Row key={`page-${n}`} message={t('materialReview.warnings.blurry', { n })}>
          {onRetake ? (
            <View className="self-start">
              <Button
                variant="outline"
                label={t('materialReview.retake')}
                accessibilityLabel={t('materialReview.retakeA11y', { n })}
                onPress={() => onRetake(n)}
              />
            </View>
          ) : null}
        </Row>
      ))}
      {illegibleOnly ? <Row message={t('materialReview.warnings.illegible')} /> : null}
      {[...new Set(others)].map((warning) => (
        <Row key={warning} message={t(MESSAGE[warning])} />
      ))}
    </View>
  );
}
