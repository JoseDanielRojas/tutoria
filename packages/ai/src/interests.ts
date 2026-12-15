// Student interests in prompts (M01-R05). Prompts get the human label from packages/i18n, never
// the raw id, so the tutor and the app use the same words. `interestOther` is guardian-typed free
// text: it is wording for examples only, rendered as quoted data and never logged.
import type { InterestId } from '@tutoria/contracts';
import { DEFAULT_LOCALE, interestText, type Locale } from '@tutoria/i18n';

/** Picker labels for interest ids, in the given locale (Spanish by default). */
export function interestLabels(
  ids: readonly InterestId[],
  locale: Locale = DEFAULT_LOCALE,
): string[] {
  return ids.map((id) => interestText(id, locale).label);
}

const MAX_INTEREST_OTHER = 40;

/**
 * Free-text interest made safe to embed in a prompt line: control characters and quotes
 * removed, whitespace collapsed, capped at 40 chars. `null` when nothing is left.
 */
export function promptSafeInterestOther(value: string | null | undefined): string | null {
  if (value == null) return null;
  const cleaned = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_INTEREST_OTHER)
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}
