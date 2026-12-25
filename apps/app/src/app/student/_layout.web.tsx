import { WebTabs } from '@/components/nav/WebTabs';
import { studentNav } from '@/components/nav/nav-items';

export default function StudentTabsWeb() {
  return <WebTabs items={studentNav} />;
}
