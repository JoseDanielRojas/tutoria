import { Link } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';

import { breakpoints, colors } from '@/theme/tokens';

import { BrandLockup } from '../brand/BrandLockup';

import type { NavItem } from './nav-items';

interface TabButtonProps extends TabTriggerSlotProps {
  item: NavItem;
  wide: boolean;
}

// The slot's `ref` is typed for View, not Pressable; it is not needed for tab behavior, so it is not forwarded.
function TabButton({ item, wide, isFocused, ref: _ref, ...props }: TabButtonProps) {
  const { t } = useTranslation();
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: Boolean(isFocused) }}
      // TabTrigger injects `flexDirection: 'row'` through style; an explicit style is merged last and wins.
      style={
        wide
          ? { flexDirection: 'column', width: 72, minHeight: 64 }
          : { flexDirection: 'column', flex: 1, minHeight: 56 }
      }
      className="items-center justify-center gap-s1 rounded-control"
    >
      <SymbolView
        name={{ ios: item.sf, android: item.md, web: item.md }}
        size={24}
        tintColor={isFocused ? colors.focus : colors['text-2']}
      />
      <Text
        numberOfLines={1}
        className={`font-sans-semibold text-caption ${isFocused ? 'text-text' : 'text-text-2'}`}
      >
        {t(item.labelKey)}
      </Text>
    </Pressable>
  );
}

/**
 * Web navigation: a left rail from tablet width up, a bottom bar on narrow screens (DESIGN.md, Navigation).
 * `footer` renders at the foot of the rail only (e.g. Ajustes for guardians).
 */
export function WebTabs({ items, footer }: { items: readonly NavItem[]; footer?: NavItem }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const wide = width >= breakpoints.tablet;

  return (
    <Tabs
      style={{
        flex: 1,
        flexDirection: wide ? 'row-reverse' : 'column',
        backgroundColor: colors.ground,
      }}
    >
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <View
          accessibilityRole="tablist"
          accessibilityLabel={t('nav.a11y.main')}
          // TabList also injects `flexDirection: 'row'`; the rail needs an explicit column.
          style={wide ? { flexDirection: 'column', width: 88 } : { flexDirection: 'row' }}
          className={wide ? 'items-center gap-s1 bg-surface-1 py-s5' : 'bg-surface-1 px-s2 py-s2'}
        >
          {wide ? (
            <View className="mb-s4">
              <BrandLockup />
            </View>
          ) : null}
          {items.map((item) => (
            <TabTrigger key={item.name} name={item.name} href={item.href} asChild>
              <TabButton item={item} wide={wide} />
            </TabTrigger>
          ))}
          {wide && footer ? (
            <View className="mt-auto">
              <Link href={footer.href} asChild>
                <TabButton item={footer} wide />
              </Link>
            </View>
          ) : null}
        </View>
      </TabList>
    </Tabs>
  );
}
