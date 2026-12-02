// Calendar dates as `YYYY-MM-DD` (`IsoDate` in the contract), read in local time so a birth date
// never shifts by a day across time zones.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(value: string): Date | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatLongDate(value: string, locale: string): string {
  const date = parseIsoDate(value);
  return date ? new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(date) : value;
}

export interface DateFieldProps {
  label: string;
  /** `YYYY-MM-DD`, or `null` before the guardian picks one. */
  value: string | null;
  onChange: (value: string) => void;
  /** Where the picker opens while `value` is null. */
  initialDate: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  error?: string | undefined;
}
