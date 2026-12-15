import { Link } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { glassBar, nightSky } from '@/theme/effects';
import { breakpoints, colors } from '@/theme/tokens';

import { BrandLockup } from '../brand/BrandLockup';

import type { NavItem } from './nav-items';

interface TabButtonProps extends TabTriggerSlotProps {
  item: NavItem;
  wide: boolean;
  /** When set, a dot on the icon; the text is the tab's accessibility label (e.g. M03-R02). */
  dot?: string | undefined;
}

// The slot's `ref` is typed for View, not Pressable; it is not needed for tab behavior, so it is not forwarded.
function TabButton({ item, wide, dot, isFocused, ref: _ref, ...props }: TabButtonProps) {
  const { t } = useTranslation();
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={dot ?? t(item.labelKey)}
      accessibilityState={{ selected: Boolean(isFocused) }}
      // TabTrigger injects `flexDirection: 'row'` through style; an explicit style is merged last and wins.
      style={
        wide
          ? { flexDirection: 'column', width: 72, minHeight: 64 }
          : { flexDirection: 'column', flex: 1, minHeight: 56 }
      }
      className="items-center justify-center gap-s1 rounded-control"
    >
      <View>
        <SymbolView
          name={{ ios: item.sf, android: item.md, web: item.md }}
          size={24}
          tintColor={isFocused ? colors.focus : colors['text-2']}
        />
        {dot ? (
          <View
            testID={`tab-dot-${item.name}`}
            className="absolute -right-[3px] -top-[2px] h-[10px] w-[10px] rounded-full border-2 border-surface-1 bg-reinforce"
          />
        ) : null}
      </View>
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
 * `footer` renders at the foot of the rail only (e.g. Ajustes for guardians). `dots` maps a tab
 * name to the accessibility label of its dot.
 */
export function WebTabs({
  items,
  footer,
  dots = {},
}: {
  items: readonly NavItem[];
  footer?: NavItem;
  dots?: Readonly<Partial<Record<string, string>>>;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const wide = width >= breakpoints.tablet;

  return (
    <Tabs style={[nightSky, { flex: 1, flexDirection: wide ? 'row-reverse' : 'column' }]}>
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <View
          accessibilityRole="tablist"
          accessibilityLabel={t('nav.a11y.main')}
          // TabList also injects `flexDirection: 'row'`; the rail needs an explicit column. The
          // style is one object: TabList's Slot (asChild) throws on a style array.
          style={StyleSheet.flatten([
            glassBar,
            wide
              ? {
                  flexDirection: 'column',
                  width: 88,
                  borderTopWidth: 0,
                  borderRightWidth: 1,
                  borderRightColor: 'rgba(249, 249, 249, 0.08)',
                }
              : { flexDirection: 'row' },
          ])}
          className={wide ? 'items-center gap-s1 py-s5' : 'px-s2 py-s2'}
        >
          {wide ? (
            <View className="mb-s4">
              <BrandLockup />
            </View>
          ) : null}
          {items.map((item) => (
            <TabTrigger key={item.name} name={item.name} href={item.href} asChild>
              <TabButton item={item} wide={wide} dot={dots[item.name]} />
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
