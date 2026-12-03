import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { colors } from '@/theme/tokens';

import { formatLongDate, parseIsoDate, toIsoDate, type DateFieldProps } from './date-value';

/**
 * A date with the platform's own picker (M01 design: "native date picker"). Android opens the
 * Material dialog; iOS shows the inline spinner under the field until "Listo". Web: `DateField.web`.
 */
export function DateField({
  label,
  value,
  onChange,
  initialDate,
  minimumDate,
  maximumDate,
  error,
}: DateFieldProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const current = (value ? parseIsoDate(value) : null) ?? initialDate;
  const shown = value ? formatLongDate(value, i18n.language) : t('dateField.choose');

  function pick() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode: 'date',
        minimumDate,
        maximumDate,
        onChange: (event, date) => {
          if (event.type === 'set' && date) onChange(toIsoDate(date));
        },
      });
    } else {
      // Opening shows a date already, so it counts as the guardian's choice.
      if (!value) onChange(toIsoDate(current));
      setOpen((o) => !o);
    }
  }

  return (
    <View className="gap-s1">
      <Text className="text-secondary font-sans-semibold text-text">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        accessibilityHint={error ?? t('dateField.hint')}
        onPress={pick}
        className={`min-h-tap justify-center rounded-control border-2 bg-ground px-s3 py-s3 ${
          open ? 'border-focus' : 'border-line'
        }`}
      >
        <Text className={`font-sans text-body ${value ? 'text-text' : 'text-text-3'}`}>
          {shown}
        </Text>
      </Pressable>
      {open ? (
        <View className="rounded-control bg-surface-1 p-s2">
          <DateTimePicker
            testID="date-field-picker"
            value={current}
            mode="date"
            display="spinner"
            themeVariant="dark"
            textColor={colors.text}
            locale={i18n.language}
            minimumDate={minimumDate}
            maximumDate={maximumDate}
            onChange={(_event, date) => {
              if (date) onChange(toIsoDate(date));
            }}
          />
          <View className="self-end">
            <Button variant="text" label={t('dateField.done')} onPress={() => setOpen(false)} />
          </View>
        </View>
      ) : null}
      {error ? (
        <Text accessibilityLiveRegion="polite" className="font-sans text-caption text-text">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
