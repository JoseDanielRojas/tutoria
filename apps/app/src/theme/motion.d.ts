export declare const duration: Readonly<Record<'fast' | 'base' | 'slow' | 'hero', number>>;
export declare const easing: Readonly<
  Record<'standard' | 'enter' | 'exit', readonly [number, number, number, number]>
>;
export declare const lift: Readonly<Record<'small' | 'large', number>>;
export declare const scaleMax: number;
export declare const shake: Readonly<{ distance: number; step: number }>;
