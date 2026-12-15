import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import type { SetupItem, SetupItemId } from '@/features/setup/setup-items';
import { colors } from '@/theme/tokens';
import { card } from '@/theme/effects';

const ICON: Record<SetupItemId, SymbolViewProps['name']> = {
  availability: { ios: 'clock', android: 'schedule', web: 'schedule' },
  calendar: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  studentMode: { ios: 'iphone', android: 'smartphone', web: 'smartphone' },
  notifications: { ios: 'bell', android: 'notifications', web: 'notifications' },
};

const STATE_KEY = {
  done: 'setupChecklist.states.done',
  pending: 'setupChecklist.states.pending',
  soon: 'setupChecklist.states.soon',
} as const;

export interface SetupChecklistProps {
  items: SetupItem[];
  onOpen: (id: SetupItemId) => void;
  onHide: () => void;
  /** The item whose flow is running in place (notifications). */
  busyItem?: SetupItemId | null;
  /** A calm message under the rows, e.g. a declined permission. */
  notice?: ReactNode;
}

/**
 * "Completa la configuración" (M01-R07, M01 design): a Midnight Panel above the home rows with
 * "n de 4 listo", "Ocultar", and one row per item with its icon, label and state. Pending rows
 * open their flow; done rows carry a mint check with "Listo" (mint never stands alone); "Pronto"
 * rows cannot be opened yet.
 */
export function SetupChecklist({ items, onOpen, onHide, busyItem, notice }: SetupChecklistProps) {
  const { t } = useTranslation();
  const done = items.filter((item) => item.state === 'done').length;
  return (
    <View style={card} className="gap-s3 rounded-card bg-surface-1 p-s4">
      <View className="flex-row items-start justify-between gap-s3">
        <View className="shrink gap-s1">
          <Text accessibilityRole="header" className="font-display text-row text-text">
            {t('setupChecklist.title')}
          </Text>
          <Text className="font-sans text-secondary text-text-2">
            {t('setupChecklist.progress', { done, total: items.length })}
          </Text>
        </View>
        <Button
          variant="text"
          label={t('setupChecklist.hide')}
          accessibilityHint={t('setupChecklist.hideHint')}
          onPress={onHide}
        />
      </View>

      <View className="-mx-s2 gap-s1">
        {items.map((item) => {
          const label = t(`setupChecklist.items.${item.id}`);
          const state = t(STATE_KEY[item.state]);
          const busy = busyItem === item.id;
          const content = (
            <>
              <View className="h-[40px] w-[40px] items-center justify-center rounded-full bg-surface-2">
                <SymbolView name={ICON[item.id]} size={20} tintColor={colors.text} />
              </View>
              <Text className="font-sans flex-1 text-body text-text">{label}</Text>
              {item.state === 'done' ? (
                <View className="flex-row items-center gap-s1">
                  <SymbolView
                    name={{
                      ios: 'checkmark.circle.fill',
                      android: 'check_circle',
                      web: 'check_circle',
                    }}
                    size={20}
                    tintColor={colors.progress}
                  />
                  <Text className="text-secondary font-sans-semibold text-text">{state}</Text>
                </View>
              ) : (
                <Text
                  className={`text-secondary ${
                    item.state === 'pending' ? 'font-sans-semibold text-text' : 'text-text-2'
                  }`}
                >
                  {state}
                </Text>
              )}
              {item.state === 'pending' ? (
                busy ? (
                  <ActivityIndicator color={colors.text} />
                ) : (
                  <SymbolView
                    name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                    size={16}
                    tintColor={colors['text-2']}
                  />
                )
              ) : null}
            </>
          );
          return item.state === 'pending' ? (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${label}, ${state}`}
              accessibilityState={{ busy, disabled: busy }}
              disabled={busy}
              onPress={() => onOpen(item.id)}
              className="min-h-tap flex-row items-center gap-s3 rounded-control px-s2 py-s2 active:bg-surface-2"
            >
              {content}
            </Pressable>
          ) : (
            <View
              key={item.id}
              accessible
              accessibilityLabel={`${label}, ${state}`}
              className="min-h-tap flex-row items-center gap-s3 rounded-control px-s2 py-s2"
            >
              {content}
            </View>
          );
        })}
      </View>
      {notice}
    </View>
  );
}
