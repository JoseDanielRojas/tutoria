import { NativeTabBar } from '@/components/nav/NativeTabBar';
import { guardianNav } from '@/components/nav/nav-items';
import { useGuardianTabDots } from '@/features/materials/material-tab-dot';

export default function GuardianTabs() {
  return <NativeTabBar items={guardianNav} dots={useGuardianTabDots()} />;
}
