import { Stack } from 'expo-router';

import { LevelThemeProvider } from '@/theme/LevelThemeProvider';

// Student area: the tabs live in (tabs)/; full-screen steps (profile picker, PIN, exit) sit
// beside them so the route guard can open them outside the tab bar (M01 design, Routes).
export default function StudentLayout() {
  // The active student's level comes with the student session (task 1, `StudentMe.level`); until
  // then the student area uses the primary level, the largest ramp (X01-R04).
  return (
    <LevelThemeProvider level="primary">
      <Stack screenOptions={{ headerShown: false }} />
    </LevelThemeProvider>
  );
}
