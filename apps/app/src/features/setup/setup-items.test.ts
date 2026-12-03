import { buildSetupItems, hasPendingItems } from './setup-items';

const status = {
  availability: true,
  calendar: false,
  studentMode: false,
  notifications: true,
};

describe('M01-R07 setup checklist items', () => {
  it('M01-R07 lists the four items in order with their states', () => {
    expect(buildSetupItems(status, { calendarAvailable: true })).toEqual([
      { id: 'availability', state: 'done' },
      { id: 'calendar', state: 'pending' },
      { id: 'studentMode', state: 'pending' },
      { id: 'notifications', state: 'done' },
    ]);
  });

  it('M01-R07 marks the calendar as coming soon while M02 has not shipped', () => {
    const items = buildSetupItems(status, { calendarAvailable: false });
    expect(items.find((item) => item.id === 'calendar')).toEqual({ id: 'calendar', state: 'soon' });
  });

  it('M01-R07 the checklist is finished when nothing is pending', () => {
    const done = { ...status, studentMode: true };
    expect(hasPendingItems(buildSetupItems(done, { calendarAvailable: false }))).toBe(false);
    expect(hasPendingItems(buildSetupItems(done, { calendarAvailable: true }))).toBe(true);
  });
});
