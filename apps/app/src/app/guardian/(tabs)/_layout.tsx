import { NativeTabBar } from '@/components/nav/NativeTabBar';
import { guardianNav } from '@/components/nav/nav-items';
import { useGuardianTabDots } from '@/features/materials/material-tab-dot';
import { useRefreshOnUpload } from '@/features/materials/materials-api';

export default function GuardianTabs() {
  useRefreshOnUpload();
  return <NativeTabBar items={guardianNav} dots={useGuardianTabDots()} />;
}
