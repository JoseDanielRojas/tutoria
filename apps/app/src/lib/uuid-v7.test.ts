import { TurnRequest } from '@tutoria/contracts';

import { uuidv7 } from './uuid-v7';

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('M05-R11 clientTurnId as UUID v7', () => {
  it('has the v7 version and variant bits', () => {
    for (let i = 0; i < 50; i += 1) expect(uuidv7()).toMatch(V7);
  });

  it('starts with the time in milliseconds', () => {
    const at = Date.UTC(2026, 11, 15, 15, 0, 0);
    const id = uuidv7(at, (n) => new Uint8Array(n));
    expect(parseInt(id.replace(/-/g, '').slice(0, 12), 16)).toBe(at);
    expect(id).toBe(
      `${at
        .toString(16)
        .padStart(12, '0')
        .replace(/^(.{8})(.{4})$/, '$1-$2')}-7000-8000-000000000000`,
    );
  });

  it('sorts by time and does not repeat', () => {
    const ids = [uuidv7(1_000), uuidv7(2_000), uuidv7(3_000)];
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(Array.from({ length: 200 }, () => uuidv7(1_000))).size).toBe(200);
  });

  it('is accepted by the turn contract', () => {
    expect(
      TurnRequest.safeParse({ clientTurnId: uuidv7(), input: { kind: 'start' } }).success,
    ).toBe(true);
  });
});
