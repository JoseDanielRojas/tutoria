export declare const colors: Readonly<
  Record<
    | 'ground'
    | 'surface-1'
    | 'surface-2'
    | 'surface-3'
    | 'line'
    | 'stage'
    | 'text'
    | 'text-2'
    | 'text-3'
    | 'accent'
    | 'accent-press'
    | 'on-accent'
    | 'ok'
    | 'on-ok'
    | 'reinforce'
    | 'on-reinforce',
    string
  >
>;
export declare const subjectArt: Readonly<
  Record<'math' | 'spanish' | 'social' | 'science' | 'english', { base: string; deep: string }>
>;
export declare const fontFamily: Readonly<
  Record<'display-semibold' | 'display-bold' | 'display', string>
>;
export declare const fontSize: Readonly<
  Record<
    'caption' | 'secondary' | 'body' | 'lead' | 'row' | 'action' | 'title' | 'hero',
    [number, number]
  >
>;
export declare const spacing: Readonly<
  Record<'s1' | 's2' | 's3' | 's4' | 's5' | 's6' | 's7', number>
>;
export declare const radius: Readonly<Record<'tile' | 'control', number>>;
export declare const breakpoints: Readonly<Record<'tablet' | 'desktop', number>>;
export declare const tap: Readonly<Record<'ios' | 'android', number>>;
