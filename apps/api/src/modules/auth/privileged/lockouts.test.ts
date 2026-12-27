import { describe, expect, it } from 'vitest';
import { pinLockoutSeconds } from './lockouts.ts';

describe('BE-AUTH-05 BE-AUTH-10 escalating PIN lockouts', () => {
  it('BE-AUTH-05 locks 15 min, then 1 h, then 24 h for every further lockout', () => {
    expect([1, 2, 3, 4, 10].map(pinLockoutSeconds)).toEqual([900, 3600, 86_400, 86_400, 86_400]);
  });

  it('BE-AUTH-05 treats an out-of-range level as the first step', () => {
    expect(pinLockoutSeconds(0)).toBe(900);
  });
});
