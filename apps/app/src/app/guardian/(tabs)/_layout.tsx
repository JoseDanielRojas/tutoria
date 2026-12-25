import { NativeTabBar } from '@/components/nav/NativeTabBar';
import { guardianNav } from '@/components/nav/nav-items';

export default function GuardianTabs() {
  return <NativeTabBar items={guardianNav} />;
}
