import { useRouter } from 'expo-router';

import { SettingsHome } from '@/features/settings/SettingsHome';

// Ajustes (M01-R15).
export default function GuardianSettings() {
  const router = useRouter();
  return <SettingsHome onNavigate={(href) => router.navigate(href)} />;
}
