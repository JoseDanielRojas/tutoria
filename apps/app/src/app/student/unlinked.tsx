import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';

// "Este dispositivo ya no está vinculado" (M01-R14); the full-screen state is M01 task 12.
export default function Unlinked() {
  return <PlaceholderScreen titleKey="studentMode.unlinked" />;
}
