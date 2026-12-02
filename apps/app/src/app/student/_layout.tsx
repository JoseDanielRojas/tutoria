import { Stack } from 'expo-router';

// Student area: the tabs live in (tabs)/; full-screen steps (profile picker, PIN, exit) sit
// beside them so the route guard can open them outside the tab bar (M01 design, Routes).
export default function StudentLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
