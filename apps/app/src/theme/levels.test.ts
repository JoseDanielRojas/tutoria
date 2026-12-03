import { FLOOR, TEXT_ROLES, levelVariables, levels } from './levels';

describe('X01-R04 level themes', () => {
  it('X01-AC10 no level goes below the caption floor or the body floor', () => {
    for (const level of Object.values(levels)) {
      for (const role of TEXT_ROLES)
        expect(level.ramp[role][0]).toBeGreaterThanOrEqual(FLOOR.caption);
      expect(level.ramp.body[0]).toBeGreaterThanOrEqual(FLOOR.body);
    }
  });

  it('X01-AC10 secondary and advanced never use a larger size than the level above', () => {
    for (const role of TEXT_ROLES) {
      expect(levels.secondary.ramp[role][0]).toBeLessThanOrEqual(levels.primary.ramp[role][0]);
      expect(levels.advanced.ramp[role][0]).toBeLessThanOrEqual(levels.secondary.ramp[role][0]);
    }
  });

  it('X01-AC10 secondary steps the reading roles down from primary', () => {
    for (const role of ['body', 'lead', 'title', 'hero'] as const) {
      expect(levels.secondary.ramp[role][0]).toBeLessThan(levels.primary.ramp[role][0]);
    }
  });

  it('X01-R04 line heights never clip their text', () => {
    for (const level of Object.values(levels)) {
      for (const role of TEXT_ROLES) {
        const [size, line] = level.ramp[role];
        expect(line).toBeGreaterThanOrEqual(Math.floor(size * 0.95));
      }
    }
  });

  it('X01-R04 primary is illustration-rich with read-aloud up front; the others are denser', () => {
    expect(levels.primary).toMatchObject({
      illustration: 'rich',
      readAloud: 'prominent',
      spacingStep: 0,
    });
    expect(levels.secondary).toMatchObject({ illustration: 'reduced', spacingStep: -1 });
    expect(levels.advanced).toMatchObject({ illustration: 'reduced', spacingStep: -1 });
  });

  it('X01-R04 exposes the ramp as CSS variables for the text-* classes', () => {
    expect(levelVariables('primary')).toMatchObject({
      '--text-body': '17px',
      '--leading-body': '26px',
      '--text-title': '30px',
    });
    expect(levelVariables('secondary')['--text-body']).toBe('16px');
    expect(Object.keys(levelVariables('advanced'))).toHaveLength(TEXT_ROLES.length * 2);
  });
});
