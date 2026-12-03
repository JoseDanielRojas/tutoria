export type Level = 'primary' | 'secondary' | 'advanced';

export type TextRole =
  'caption' | 'secondary' | 'body' | 'lead' | 'row' | 'action' | 'cover-title' | 'title' | 'hero';

export interface LevelTheme {
  /** [size, lineHeight] in px per text role. */
  ramp: Readonly<Record<TextRole, readonly [number, number]>>;
  /** 0 keeps the spacing scale; -1 tightens it one step. */
  spacingStep: 0 | -1;
  illustration: 'rich' | 'reduced';
  readAloud: 'prominent' | 'available';
}

export declare const TEXT_ROLES: readonly TextRole[];
export declare const FLOOR: Readonly<{ caption: number; body: number }>;
export declare const levels: Readonly<Record<Level, LevelTheme>>;
export declare function levelVariables(level: Level): Record<string, string>;
export declare function sizeVar(role: TextRole): string;
export declare function lineVar(role: TextRole): string;
