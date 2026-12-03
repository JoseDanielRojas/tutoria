import { vars } from 'nativewind';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';

import { levelVariables, levels, type Level, type LevelTheme } from './levels';

const LevelContext = createContext<Level>('primary');

/**
 * Sets the level theme for everything inside (X01-R04): the `text-*` classes read their size from
 * CSS variables, so a level change re-sizes every text role without touching the screens.
 * Guardian surfaces use `secondary`; the student area uses the active student's level.
 */
export function LevelThemeProvider({ level, children }: { level: Level; children: ReactNode }) {
  const style = useMemo(() => vars(levelVariables(level)), [level]);
  return (
    <LevelContext.Provider value={level}>
      <View style={[{ flex: 1 }, style]}>{children}</View>
    </LevelContext.Provider>
  );
}

/** The active level and its ramp, spacing step and illustration density. Primary by default. */
export function useLevelTheme(): LevelTheme & { level: Level } {
  const level = useContext(LevelContext);
  return { level, ...levels[level] };
}
