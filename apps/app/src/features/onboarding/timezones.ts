/** Default family time zone (M01-R02). */
export const DEFAULT_TIMEZONE = 'America/Costa_Rica';

/**
 * Time zones offered on the family step: Costa Rica first, then the region and the places
 * Costa Rican families most often live in. `key` names the label under
 * `onboarding.family.timezones.*`. The API accepts any IANA name, so the list can grow.
 */
export const TIMEZONES = [
  { id: 'America/Costa_Rica', key: 'costaRica' },
  { id: 'America/Panama', key: 'panama' },
  { id: 'America/Managua', key: 'nicaragua' },
  { id: 'America/Tegucigalpa', key: 'honduras' },
  { id: 'America/El_Salvador', key: 'elSalvador' },
  { id: 'America/Guatemala', key: 'guatemala' },
  { id: 'America/Mexico_City', key: 'mexicoCity' },
  { id: 'America/Bogota', key: 'bogota' },
  { id: 'America/New_York', key: 'newYork' },
  { id: 'America/Los_Angeles', key: 'losAngeles' },
  { id: 'Europe/Madrid', key: 'madrid' },
] as const;

export type TimezoneId = (typeof TIMEZONES)[number]['id'];

export function isOfferedTimezone(value: unknown): value is TimezoneId {
  return TIMEZONES.some((tz) => tz.id === value);
}

export function timezoneLabelKey(id: TimezoneId): string {
  const key = TIMEZONES.find((tz) => tz.id === id)?.key ?? 'costaRica';
  return `onboarding.family.timezones.${key}`;
}
