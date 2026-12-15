import { WebTabs } from '@/components/nav/WebTabs';
import { guardianNav, guardianSettings } from '@/components/nav/nav-items';
import { useGuardianTabDots } from '@/features/materials/material-tab-dot';

export default function GuardianTabsWeb() {
  return <WebTabs items={guardianNav} footer={guardianSettings} dots={useGuardianTabDots()} />;
}
