import { WebTabs } from '@/components/nav/WebTabs';
import { guardianNav, guardianSettings } from '@/components/nav/nav-items';

export default function GuardianTabsWeb() {
  return <WebTabs items={guardianNav} footer={guardianSettings} />;
}
