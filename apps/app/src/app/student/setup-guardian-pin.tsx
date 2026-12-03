import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';

// Student mode setup on this device: guardian PIN, pairing and secure storage (M01-R09, M01-R10).
// The done screen (M01-R06) opens it; the screen is M01 task 9.
export default function SetupGuardianPin() {
  return <PlaceholderScreen titleKey="studentMode.setup" />;
}
