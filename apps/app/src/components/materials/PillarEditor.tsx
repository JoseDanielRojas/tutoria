import { MAX_OBJECTIVES, MIN_OBJECTIVES } from '@tutoria/contracts';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import {
  canAddPillar,
  canRemovePillar,
  isPillarTitleValid,
  type Pillar,
} from '@/features/materials/review-form';
import { colors } from '@/theme/tokens';

export interface PillarEditorProps {
  pillars: readonly Pillar[];
  /** Detected objectives the chosen topic does not have yet, offered with "＋" (M03-R11). */
  suggestions: readonly Pillar[];
  studentName?: string | undefined;
  onRename: (key: string, title: string) => void;
  onRemove: (key: string) => void;
  onAdd: (pillar?: Pillar) => void;
}

/**
 * The pillars of the chosen topic, 3 to 6 (M03-R11). New pillars can be renamed and removed;
 * the existing topic's ones only renamed (M03-AC05). Adding stops at 6.
 */
export function PillarEditor({
  pillars,
  suggestions,
  studentName,
  onRename,
  onRemove,
  onAdd,
}: PillarEditorProps) {
  const { t } = useTranslation();
  const room = canAddPillar(pillars);
  const missing = Math.max(MIN_OBJECTIVES - pillars.length, 0);
  const locked = pillars.some((pillar) => !canRemovePillar(pillar));

  return (
    <View className="gap-s3">
      <View className="gap-s1">
        <Text accessibilityRole="header" className="font-sans-semibold text-body text-text">
          {t('materialReview.pillars')}
        </Text>
        <Text className="font-sans text-caption text-text-2">
          {studentName
            ? t('materialReview.pillarsHint', { name: studentName })
            : t('materialReview.pillarsHintNoName')}
        </Text>
        {locked ? (
          <Text className="font-sans text-caption text-text-2">
            {t('materialReview.pillarLocked')}
          </Text>
        ) : null}
      </View>

      {pillars.map((pillar, n) => {
        const label = t('materialReview.pillarLabel', { n: n + 1 });
        const empty = pillar.title.trim() === '';
        return (
          <View key={pillar.key} className="flex-row items-start gap-s2">
            <View className="flex-1">
              <TextField
                label={label}
                value={pillar.title}
                onChangeText={(title) => onRename(pillar.key, title)}
                maxLength={200}
                autoCapitalize="sentences"
                hint={empty ? t('materialReview.pillarError') : undefined}
                error={
                  !empty && !isPillarTitleValid(pillar.title)
                    ? t('materialReview.pillarError')
                    : undefined
                }
              />
            </View>
            {canRemovePillar(pillar) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('materialReview.removePillar', { n: n + 1 })}
                onPress={() => onRemove(pillar.key)}
                className="mt-s5 min-h-tap min-w-tap items-center justify-center rounded-control active:bg-surface-2"
              >
                <SymbolView
                  name={{ ios: 'xmark', android: 'close', web: 'close' }}
                  size={20}
                  tintColor={colors['text-2']}
                />
              </Pressable>
            ) : (
              <View className="mt-s5 min-h-tap min-w-tap items-center justify-center">
                <SymbolView
                  name={{ ios: 'lock', android: 'lock', web: 'lock' }}
                  size={18}
                  tintColor={colors['text-3']}
                  accessibilityElementsHidden
                />
              </View>
            )}
          </View>
        );
      })}

      <Text
        accessibilityLiveRegion="polite"
        className={`font-sans text-caption ${missing > 0 ? 'text-text' : 'text-text-2'}`}
      >
        {missing > 0
          ? t('materialReview.pillarsTooFew', { count: missing })
          : pillars.length >= MAX_OBJECTIVES
            ? t('materialReview.pillarsFull')
            : t('materialReview.pillarsCount', { count: pillars.length })}
      </Text>

      {room && suggestions.length > 0 ? (
        <View className="gap-s2">
          <Text className="text-secondary font-sans-semibold text-text-2">
            {t('materialReview.detected')}
          </Text>
          {suggestions.map((pillar) => (
            <Pressable
              key={pillar.key}
              accessibilityRole="button"
              accessibilityLabel={t('materialReview.addDetectedA11y', { title: pillar.title })}
              onPress={() => onAdd(pillar)}
              className="min-h-tap flex-row items-center gap-s2 rounded-control border-2 border-dashed border-line px-s3 py-s2 active:bg-surface-2"
            >
              <SymbolView
                name={{ ios: 'plus', android: 'add', web: 'add' }}
                size={18}
                tintColor={colors.focus}
              />
              <Text className="flex-1 font-sans text-body text-text">{pillar.title}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {room ? (
        <View className="self-start">
          <Button variant="outline" label={t('materialReview.addPillar')} onPress={() => onAdd()} />
        </View>
      ) : null}
    </View>
  );
}
