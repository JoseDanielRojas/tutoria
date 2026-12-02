import { Stack } from 'expo-router';

// Guardian area: the tab destinations plus Ajustes, which sits outside the tab bar (max 5 native tabs).
export default function GuardianLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
