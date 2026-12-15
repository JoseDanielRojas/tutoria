import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import type { PreparedPage } from '@/features/materials/prepare-image';
import { colors } from '@/theme/tokens';
import { card } from '@/theme/effects';

function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: SymbolViewProps['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  // The first page cannot move earlier nor the last later: an empty slot keeps the columns.
  // `tap` exists only as a min size (44 pt / 48 dp, M03-R19), so these use min-h and min-w.
  if (disabled) return <View className="min-h-tap min-w-tap" />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="min-h-tap min-w-tap items-center justify-center rounded-full active:bg-surface-3"
    >
      <SymbolView name={icon} size={20} tintColor={colors.text} />
    </Pressable>
  );
}

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

/**
 * The pages of a new material (M03-R03): numbered photos that can be moved and removed, or one
 * PDF. "Mover" buttons instead of drag, so it works the same with touch, mouse and screen
 * readers.
 */
export function PageTray({
  pages,
  onMove,
  onRemove,
}: {
  pages: readonly PreparedPage[];
  onMove: (index: number, by: -1 | 1) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useTranslation();
  const pdf = pages[0]?.contentType === 'application/pdf' ? pages[0] : null;

  if (pdf) {
    return (
      <View style={card} className="flex-row items-center gap-s3 rounded-card bg-surface-1 p-s2">
        <View
          accessible
          accessibilityLabel={t('materialUpload.pdfA11y', { size: megabytes(pdf.sizeBytes) })}
          className="flex-1 flex-row items-center gap-s3"
        >
          <View className="h-[64px] w-[48px] items-center justify-center rounded-[8px] bg-surface-2">
            <SymbolView
              name={{ ios: 'doc.richtext', android: 'picture_as_pdf', web: 'picture_as_pdf' }}
              size={22}
              tintColor={colors['text-2']}
            />
          </View>
          <View className="flex-1 gap-s1">
            <Text className="font-sans-semibold text-body text-text">
              {t('materialUpload.pdf')}
            </Text>
            <Text className="text-secondary font-sans text-text-2">{megabytes(pdf.sizeBytes)}</Text>
          </View>
        </View>
        <IconButton
          icon={{ ios: 'xmark', android: 'close', web: 'close' }}
          label={t('materialUpload.removePdf')}
          onPress={() => onRemove(0)}
        />
      </View>
    );
  }

  return (
    <View className="gap-s2">
      {pages.map((page, index) => {
        const n = index + 1;
        return (
          <View
            key={page.uri}
            style={card}
            className="flex-row items-center gap-s3 rounded-card bg-surface-1 p-s2"
          >
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={t('materialUpload.pageA11y', { n, total: pages.length })}
              className="flex-1 flex-row items-center gap-s3"
            >
              <Image
                source={{ uri: page.uri }}
                contentFit="cover"
                style={{ width: 48, height: 64, borderRadius: 8 }}
              />
              <Text className="font-sans-semibold text-body text-text">
                {t('materialUpload.page', { n })}
              </Text>
            </View>
            <IconButton
              icon={{ ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' }}
              label={t('materialUpload.moveUp', { n })}
              disabled={index === 0}
              onPress={() => onMove(index, -1)}
            />
            <IconButton
              icon={{ ios: 'arrow.down', android: 'arrow_downward', web: 'arrow_downward' }}
              label={t('materialUpload.moveDown', { n })}
              disabled={index === pages.length - 1}
              onPress={() => onMove(index, 1)}
            />
            <IconButton
              icon={{ ios: 'xmark', android: 'close', web: 'close' }}
              label={t('materialUpload.remove', { n })}
              onPress={() => onRemove(index)}
            />
          </View>
        );
      })}
    </View>
  );
}
