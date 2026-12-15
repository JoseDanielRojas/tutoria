import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

function Source({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: SymbolViewProps['name'];
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="min-h-[72px] flex-1 items-center justify-center gap-s1 rounded-control border border-line bg-surface-1 px-s2 py-s2 active:bg-surface-2"
    >
      <SymbolView name={icon} size={24} tintColor={colors.text} />
      <Text className="text-secondary font-sans-semibold text-text">{label}</Text>
    </Pressable>
  );
}

/**
 * The page sources (M03-R04): "Tomar foto" only where there is a camera, "Galería" and "PDF",
 * with the reminder to photograph pages and never people (M03-R17).
 */
export function PageSourceButtons({
  onCamera,
  onGallery,
  onPdf,
  disabled = false,
  student = false,
}: {
  /** Absent on a device without a camera (e.g. a desktop browser). */
  onCamera?: (() => void) | undefined;
  onGallery: () => void;
  onPdf: () => void;
  disabled?: boolean;
  /** Student mode: the reminder says "tú" (M03-R16, R19). */
  student?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-s3">
      <View className="flex-row gap-s2">
        {onCamera ? (
          <Source
            icon={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }}
            label={t('materialUpload.camera')}
            onPress={onCamera}
            disabled={disabled}
          />
        ) : null}
        <Source
          icon={{ ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' }}
          label={t('materialUpload.gallery')}
          onPress={onGallery}
          disabled={disabled}
        />
        <Source
          icon={{ ios: 'doc.richtext', android: 'picture_as_pdf', web: 'picture_as_pdf' }}
          label={t('materialUpload.pdfSource')}
          onPress={onPdf}
          disabled={disabled}
        />
      </View>
      <Text className="text-secondary font-sans text-text-2">
        {t('materialUpload.reminder', { context: student ? 'student' : undefined })}
      </Text>
    </View>
  );
}
