import { useTranslation } from 'react-i18next';
import { Platform, Pressable, Text, View, type ViewStyle } from 'react-native';

import { brandGradient } from '@/theme/tokens';

const gradientCss = `linear-gradient(${brandGradient.angle}deg, ${brandGradient.stops
  .map(({ color, at }) => `${color} ${Math.round(at * 100)}%`)
  .join(', ')})`;

/** Until covers (subject × interest art) exist, the cover is the brand gradient. */
const coverStyle = (
  Platform.OS === 'web'
    ? { backgroundImage: gradientCss }
    : { experimental_backgroundImage: gradientCss }
) as ViewStyle;

export interface SessionTopBarProps {
  /** The topic title, or null while it loads or when it could not be read. */
  title: string | null;
  /** The subject's name, when known. */
  subject: string | null;
  wide: boolean;
  /** «Pausa»: back to Hoy with no request; the session stays open (M05-R15). */
  onPause: () => void;
  /** Primary topics: the read-aloud switch (M05-R20). Hidden when null. */
  readAloud?: { on: boolean; onToggle: () => void } | null;
}

/** The topic bar (M05-R02): cover, title, subject, the read-aloud switch (primary) and «Pausa». */
export function SessionTopBar({ title, subject, wide, onPause, readAloud }: SessionTopBarProps) {
  const { t } = useTranslation();
  const shown = title ?? t('session.titleFallback');
  return (
    <View className="flex-row items-center gap-s3">
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('session.coverLabel', { title: shown })}
        className={`rounded-control bg-primary ${wide ? 'h-[52px] w-[36px]' : 'h-[40px] w-[28px]'}`}
        style={coverStyle}
      />
      <View className="flex-1">
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          className={`font-display uppercase text-text ${wide ? 'text-title' : 'text-lead'}`}
        >
          {shown}
        </Text>
        {subject ? (
          <Text numberOfLines={1} className="font-sans text-caption text-text-3">
            {subject}
          </Text>
        ) : null}
      </View>
      {readAloud ? (
        <Pressable
          onPress={readAloud.onToggle}
          accessibilityRole="switch"
          accessibilityLabel={t('session.readAloud.label')}
          accessibilityState={{ checked: readAloud.on }}
          hitSlop={4}
          className={`min-h-tap min-w-tap items-center justify-center rounded-pill border px-s3 active:bg-surface-2 ${
            readAloud.on ? 'border-progress' : 'border-line'
          }`}
        >
          <Text
            className={`font-sans text-secondary font-bold ${readAloud.on ? 'text-progress' : 'text-text-3'}`}
          >
            {readAloud.on ? t('session.readAloud.on') : t('session.readAloud.off')}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={onPause}
        accessibilityRole="button"
        accessibilityHint={t('session.pauseHint')}
        hitSlop={4}
        className="min-h-tap min-w-tap items-center justify-center rounded-pill border border-line px-s4 active:bg-surface-2"
      >
        <Text className="font-sans text-secondary font-bold text-text-2">{t('session.pause')}</Text>
      </Pressable>
    </View>
  );
}
