import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';

// Route-guard target for a device in student mode (M01-R11); the screen is M01 task 10.
export default function PickProfile() {
  return <PlaceholderScreen titleKey="studentMode.pickProfile" />;
}
