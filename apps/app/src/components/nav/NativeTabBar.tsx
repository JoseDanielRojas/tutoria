import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';

import { colors } from '@/theme/tokens';

import type { NavItem } from './nav-items';

/** iOS tab bar / Material navigation bar (platform: adaptive). Web uses WebTabs instead. */
export function NativeTabBar({ items }: { items: readonly NavItem[] }) {
  const { t } = useTranslation();
  return (
    <NativeTabs
      backgroundColor={colors['surface-1']}
      indicatorColor={colors['surface-3']}
      labelStyle={{ selected: { color: colors.text } }}
    >
      {items.map((item) => (
        <NativeTabs.Trigger key={item.name} name={item.name}>
          <NativeTabs.Trigger.Label>{t(item.labelKey)}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={item.sf} md={item.md} />
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
