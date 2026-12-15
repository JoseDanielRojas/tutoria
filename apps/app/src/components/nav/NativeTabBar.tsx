import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';

import { colors } from '@/theme/tokens';

import type { NavItem } from './nav-items';

/**
 * iOS tab bar / Material navigation bar (platform: adaptive). Web uses WebTabs instead. `dots`
 * maps a tab name to the accessibility label of its dot, an empty badge (e.g. M03-R02).
 */
export function NativeTabBar({
  items,
  dots = {},
}: {
  items: readonly NavItem[];
  dots?: Readonly<Partial<Record<string, string>>>;
}) {
  const { t } = useTranslation();
  return (
    <NativeTabs
      backgroundColor={colors['surface-1']}
      indicatorColor={colors['surface-3']}
      labelStyle={{ selected: { color: colors.text } }}
      badgeBackgroundColor={colors.reinforce}
    >
      {items.map((item) => (
        <NativeTabs.Trigger
          key={item.name}
          name={item.name}
          accessibilityLabel={dots[item.name] ?? t(item.labelKey)}
        >
          <NativeTabs.Trigger.Label>{t(item.labelKey)}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={item.sf} md={item.md} />
          <NativeTabs.Trigger.Badge hidden={!dots[item.name]} />
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
