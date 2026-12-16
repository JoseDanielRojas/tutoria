import { hasMath, splitMath } from './math-spans';

describe('M05-R06 math spans in tutor text', () => {
  it('finds inline math with $…$ and \\(…\\)', () => {
    expect(splitMath('Mira: $\\frac{1}{2}$ y \\(x+1\\).')).toEqual([
      { kind: 'text', value: 'Mira: ' },
      { kind: 'math', value: '\\frac{1}{2}', display: false },
      { kind: 'text', value: ' y ' },
      { kind: 'math', value: 'x+1', display: false },
      { kind: 'text', value: '.' },
    ]);
  });

  it('finds display math with $$…$$ and \\[…\\]', () => {
    expect(splitMath('$$a^2+b^2=c^2$$')).toEqual([
      { kind: 'math', value: 'a^2+b^2=c^2', display: true },
    ]);
    expect(splitMath('Así: \\[ x = 2 \\]')).toEqual([
      { kind: 'text', value: 'Así: ' },
      { kind: 'math', value: 'x = 2', display: true },
    ]);
  });

  it('keeps prices as text (the pandoc rule)', () => {
    expect(hasMath('Cuesta $5 y luego $10.')).toBe(false);
    expect(hasMath('Gané $ 3 y $ 4')).toBe(false);
    expect(hasMath('Tengo $5, $x$ no')).toBe(true);
  });

  it('treats \\$ as a dollar and an unclosed delimiter as text', () => {
    expect(splitMath('Son \\$20')).toEqual([{ kind: 'text', value: 'Son $20' }]);
    expect(splitMath('abre \\( sin cerrar')).toEqual([
      { kind: 'text', value: 'abre \\( sin cerrar' },
    ]);
    expect(hasMath('$$ $$')).toBe(false);
  });

  it('does not let inline $ math cross a line break', () => {
    expect(hasMath('$a\nb$')).toBe(false);
  });
});
