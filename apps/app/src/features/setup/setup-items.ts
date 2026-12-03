import type { SetupStatus } from './setup-api';

/** The checklist items, in display order (M01-R07). */
export const SETUP_ITEM_IDS = ['availability', 'calendar', 'studentMode', 'notifications'] as const;
export type SetupItemId = (typeof SETUP_ITEM_IDS)[number];

/** `soon`: the flow has not shipped yet (the calendar until M02), so the item cannot be opened. */
export type SetupItemState = 'done' | 'pending' | 'soon';

export interface SetupItem {
  id: SetupItemId;
  state: SetupItemState;
}

export interface SetupItemOptions {
  /** M02 (school calendar) has shipped. */
  calendarAvailable: boolean;
}

/** M02 has not shipped: the calendar item shows "Pronto". */
export const CALENDAR_SETUP_AVAILABLE = false;

export function buildSetupItems(status: SetupStatus, options: SetupItemOptions): SetupItem[] {
  return SETUP_ITEM_IDS.map((id) => {
    if (id === 'calendar' && !options.calendarAvailable) return { id, state: 'soon' };
    return { id, state: status[id] ? 'done' : 'pending' };
  });
}

/** The checklist shows only while something can still be done (M01-R07). */
export function hasPendingItems(items: SetupItem[]): boolean {
  return items.some((item) => item.state === 'pending');
}
