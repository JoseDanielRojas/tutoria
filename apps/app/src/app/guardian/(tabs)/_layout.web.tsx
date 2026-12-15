import { WebTabs } from '@/components/nav/WebTabs';
import { guardianNav, guardianSettings } from '@/components/nav/nav-items';
import { useGuardianTabDots } from '@/features/materials/material-tab-dot';
import { useRefreshOnUpload } from '@/features/materials/materials-api';

export default function GuardianTabsWeb() {
  useRefreshOnUpload();
  return <WebTabs items={guardianNav} footer={guardianSettings} dots={useGuardianTabDots()} />;
}
