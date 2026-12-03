import { brandLockup, colors, contrastPairs } from './tokens';

/** WCAG 2.x relative luminance of a `#rrggbb` color. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('X01-R02 theme contrast', () => {
  it.each(contrastPairs.map((p) => [p.fg, p.bg, p.min] as const))(
    'X01-AC01 %s on %s meets %s:1',
    (fg, bg, min) => {
      expect(ratio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
    },
  );

  it('X01-AC01 covers the text roles on every surface', () => {
    for (const bg of ['ground', 'surface-1', 'surface-2', 'surface-3'] as const) {
      for (const fg of ['text', 'text-2'] as const) {
        expect(contrastPairs).toContainEqual({ fg, bg, min: 4.5 });
      }
    }
  });

  it('X01-R01 every lockup color reads on ground as large text (3:1)', () => {
    for (const color of [brandLockup.frankie, ...brandLockup.tutoria, brandLockup.swoosh]) {
      expect(ratio(color, colors.ground)).toBeGreaterThanOrEqual(3);
    }
  });

  it('X01-R02 the WCAG helper matches known values', () => {
    expect(ratio('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(ratio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });
});
