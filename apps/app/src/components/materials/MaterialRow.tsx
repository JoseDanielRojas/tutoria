import type { MaterialKind } from '@tutoria/contracts';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import type { MaterialGroup } from '@/features/materials/material-list';
import { card, lift } from '@/theme/effects';
import { colors } from '@/theme/tokens';
import { useInteraction } from '@/theme/use-interaction';

const THUMB: Record<MaterialKind, SymbolViewProps['name']> = {
  photo: { ios: 'doc.text.image', android: 'image', web: 'image' },
  pdf: { ios: 'doc.richtext', android: 'picture_as_pdf', web: 'picture_as_pdf' },
  document: { ios: 'doc.text', android: 'description', web: 'description' },
};

// Each state carries its word, never color alone (DESIGN.md). «Revisar» uses the reinforce
// orange of the mockup; «Listo» the mint progress fill with a check.
const BADGE: Record<MaterialGroup, { box: string; text: string }> = {
  review: { box: 'bg-reinforce', text: 'text-on-reinforce' },
  processing: { box: 'border border-line', text: 'text-text-2' },
  ready: { box: 'bg-progress', text: 'text-on-progress' },
  failed: { box: 'border border-line', text: 'text-text' },
};

export interface MaterialRowProps {
  kind: MaterialKind;
  group: MaterialGroup;
  /** The topic title when there is one, else the subject or "Sin materia". */
  title: string;
  /** e.g. "Matemáticas · 3 páginas · hace 2 minutos", or "Leyendo las páginas…". */
  meta: string;
  onPress?: () => void;
}

/**
 * One material in the Material tab (M03-R01): a page thumbnail, the title, a line of detail and
 * the state as a word. Page images are not in the list response, so the thumbnail is the kind's
 * symbol until the API offers one.
 */
export function MaterialRow({ kind, group, title, meta, onPress }: MaterialRowProps) {
  const { t } = useTranslation();
  const status = t(`materials.status.${group}`);
  const badge = BADGE[group];
  const state = useInteraction();
  return (
    <Pressable
      accessible
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${title}, ${meta}, ${status}`}
      disabled={!onPress}
      onPress={onPress}
      {...state.handlers}
      // Night theme: a row that opens lifts with the white ring when pointed at or pressed.
      style={onPress && state.active ? [card, lift()] : card}
      className="min-h-tap flex-row items-center gap-s3 rounded-card bg-surface-1 px-s3 py-s3"
    >
      <View className="h-[48px] w-[40px] items-center justify-center rounded-[8px] bg-surface-2">
        <SymbolView name={THUMB[kind]} size={20} tintColor={colors['text-2']} />
      </View>
      <View className="flex-1 gap-s1">
        <Text numberOfLines={2} className="font-sans-semibold text-body text-text">
          {title}
        </Text>
        <Text numberOfLines={2} className="text-secondary font-sans text-text-2">
          {meta}
        </Text>
      </View>
      <View className={`flex-row items-center gap-s1 rounded-full px-s2 py-s1 ${badge.box}`}>
        {group === 'ready' ? (
          <SymbolView
            name={{ ios: 'checkmark', android: 'check', web: 'check' }}
            size={12}
            tintColor={colors['on-progress']}
          />
        ) : null}
        <Text className={`font-sans-semibold text-caption ${badge.text}`}>{status}</Text>
      </View>
    </Pressable>
  );
}
