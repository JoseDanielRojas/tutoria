import { NativeTabBar } from '@/components/nav/NativeTabBar';
import { studentNav } from '@/components/nav/nav-items';

export default function StudentTabs() {
  return <NativeTabBar items={studentNav} />;
}
