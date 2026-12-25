// UI strings, Spanish first (CLAUDE.md: never hard-code UI strings).
// TODO(FE): string catalogs for es-CR and en; owned with the frontend.
export const SUPPORTED_LOCALES = ['es-CR', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'es-CR';
