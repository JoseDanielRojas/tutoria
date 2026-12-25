// Top-level destinations (FE-NAV-01, FE-NAV-03). Icons: SF Symbols on iOS, Material Symbols on Android and web.
import type { Href } from 'expo-router';
import type { NativeTabs } from 'expo-router/native-tabs';
import type { ComponentProps } from 'react';

// The Icon props are a union (sf/md variant vs src variant): pick the symbol names out of it.
type IconProps = ComponentProps<typeof NativeTabs.Trigger.Icon>;
type SfOf<P> = P extends { sf?: infer S } ? S : never;
type MdOf<P> = P extends { md?: infer M } ? M : never;
export type SfSymbol = Extract<SfOf<IconProps>, string>;
export type MaterialSymbol = Extract<MdOf<IconProps>, string>;

export interface NavItem {
  /** Route file name inside the tabs layout. */
  name: string;
  /** Href used by the web tab list. */
  href: Href;
  /** i18n key for the label. */
  labelKey: string;
  sf: SfSymbol;
  md: MaterialSymbol;
}

export const studentNav: readonly NavItem[] = [
  { name: 'index', href: '/student', labelKey: 'nav.student.today', sf: 'sun.max', md: 'today' },
  {
    name: 'subjects',
    href: '/student/subjects',
    labelKey: 'nav.student.subjects',
    sf: 'books.vertical',
    md: 'menu_book',
  },
  {
    name: 'plan',
    href: '/student/plan',
    labelKey: 'nav.student.plan',
    sf: 'calendar',
    md: 'calendar_month',
  },
  {
    name: 'achievements',
    href: '/student/achievements',
    labelKey: 'nav.student.achievements',
    sf: 'trophy',
    md: 'emoji_events',
  },
];

// Android allows at most 5 native tabs and iOS shows 5: Ajustes lives outside the tab bar (DESIGN.md, Navigation).
export const guardianNav: readonly NavItem[] = [
  { name: 'index', href: '/guardian', labelKey: 'nav.guardian.home', sf: 'house', md: 'home' },
  {
    name: 'calendar',
    href: '/guardian/calendar',
    labelKey: 'nav.guardian.calendar',
    sf: 'calendar',
    md: 'calendar_month',
  },
  {
    name: 'material',
    href: '/guardian/material',
    labelKey: 'nav.guardian.material',
    sf: 'camera',
    md: 'photo_camera',
  },
  {
    name: 'plan',
    href: '/guardian/plan',
    labelKey: 'nav.guardian.plan',
    sf: 'list.bullet',
    md: 'checklist',
  },
  {
    name: 'reports',
    href: '/guardian/reports',
    labelKey: 'nav.guardian.reports',
    sf: 'chart.bar',
    md: 'bar_chart',
  },
];

export const guardianSettings: NavItem = {
  name: 'settings',
  href: '/guardian/settings',
  labelKey: 'nav.guardian.settings',
  sf: 'gearshape',
  md: 'settings',
};
