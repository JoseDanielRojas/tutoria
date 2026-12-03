export type ColorRole =
  | 'ground'
  | 'surface-1'
  | 'surface-2'
  | 'surface-3'
  | 'line'
  | 'stage'
  | 'text'
  | 'text-2'
  | 'text-3'
  | 'primary'
  | 'primary-press'
  | 'on-primary'
  | 'focus'
  | 'on-focus'
  | 'progress'
  | 'on-progress'
  | 'reward'
  | 'on-reward'
  | 'reinforce'
  | 'on-reinforce'
  | 'danger';

export declare const colors: Readonly<Record<ColorRole, string>>;
export declare const contrastPairs: readonly { fg: ColorRole; bg: ColorRole; min: number }[];
export declare const brandGradient: Readonly<{
  angle: number;
  stops: readonly { color: string; at: number }[];
}>;
export declare const brandLockup: Readonly<{
  frankie: string;
  /** One color per letter of "TUTORIA". */
  tutoria: readonly [string, string, string, string, string, string, string];
  swoosh: string;
}>;
export declare const subjectArt: Readonly<
  Record<'math' | 'spanish' | 'social' | 'science' | 'english', { base: string; deep: string }>
>;
export declare const fontFamily: Readonly<
  Record<'sans' | 'sans-medium' | 'sans-semibold' | 'sans-bold' | 'display' | 'cinematic', string>
>;
export declare const spacing: Readonly<
  Record<'s1' | 's2' | 's3' | 's4' | 's5' | 's6' | 's7', number>
>;
export declare const radius: Readonly<Record<'card' | 'control' | 'pill', number>>;
export declare const breakpoints: Readonly<Record<'tablet' | 'desktop', number>>;
export declare const tap: Readonly<Record<'ios' | 'android', number>>;
