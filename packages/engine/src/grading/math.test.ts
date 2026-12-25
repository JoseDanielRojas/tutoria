import { describe, expect, it } from 'vitest';

import { checkMathSteps, mathEquivalent, normalizeMathInput, parseMath } from './math.ts';

describe('BE-GRD-02 math equivalence table', () => {
  const equivalent: [string, string][] = [
    ['1/2', '0.5'],
    ['1/2', '0,5'], // decimal comma (Costa Rica)
    ['3/4', '6/8'],
    ['2 1/2', '5/2'], // mixed number
    ['0.1 + 0.2', '0.3'], // exact with fractions
    ['-3', '−3'], // unicode minus
    ['6', '2×3'],
    ['2', '8÷4'],
    ['9', '3²'],
    ['sqrt(2)', '√2'],
    ['sqrt(2)/2', '1/sqrt(2)'],
    ['pi', 'π'],
    ['2x + 2', '2(x + 1)'],
    ['(x+1)^2', 'x^2 + 2x + 1'],
    ['x^2 - y^2', '(x - y)(x + y)'],
    ['sin(x)^2 + cos(x)^2', '1'],
    ['sen(x)', 'sin(x)'],
    ['log(100)', '2'], // school log is base 10
    ['ln(e)', '1'],
    ['5', 'x = 5'],
    ['x = 5', '5'],
    ['y = 2x + 1', '2x - y + 1 = 0'],
    ['2x + 3 = 7', 'x = 2'],
    ['2 + 2 = 4', '1 + 3 = 4'],
    ['2x/4', 'x/2'],
  ];
  it.each(equivalent)('BE-GRD-02 %s ≡ %s', (a, b) => {
    expect(mathEquivalent(a, b).equivalent).toBe(true);
  });

  const notEquivalent: [string, string][] = [
    ['1/3', '0.333'], // fractions are compared exactly
    ['1/2', '0.51'],
    ['2x + 2', '2x + 1'],
    ['(x+1)^2', 'x^2 + 1'],
    ['x = 2', 'x = 3'],
    ['x^2 = 4', 'x = 2'], // loses a root
    ['2 + 2 = 4', '2 + 2 = 5'],
    ['5', 'x + 1 = 6'], // not solved for a variable
    ['sqrt(2)', '1.414'],
    ['sqrt(-1)', '1'], // complex results are not real answers
    ['x', 'sqrt(x - 100)'], // undefined at every sample point
  ];
  it.each(notEquivalent)('BE-GRD-02 %s ≢ %s', (a, b) => {
    expect(mathEquivalent(a, b).equivalent).toBe(false);
  });

  it('BE-GRD-02 reports how equivalence was decided', () => {
    expect(mathEquivalent('1/2', '0.5').reason).toBe('exact');
    expect(mathEquivalent('sqrt(2)', '2^0.5').reason).toBe('numeric');
    expect(mathEquivalent('2x + 2', '2(x + 1)').reason).toBe('symbolic');
    expect(mathEquivalent('x^2 - y^2', '(x - y)(x + y)').reason).toBe('sampling');
    expect(mathEquivalent('1/3', '0.333').reason).toBe('not_equivalent');
  });

  it('BE-GRD-02 tolerance applies only to non-exact comparisons', () => {
    expect(mathEquivalent('sqrt(2)', '1.4142', { tolerance: 1e-4 }).equivalent).toBe(true);
    expect(mathEquivalent('1/3', '0.3333', { tolerance: 1e-3 }).equivalent).toBe(false);
  });

  it('BE-GRD-02 can require a reduced fraction', () => {
    const opts = { requireReducedFraction: true };
    expect(mathEquivalent('1/2', '2/4', opts)).toEqual({
      equivalent: false,
      reason: 'not_reduced',
    });
    expect(mathEquivalent('-1/2', '-(2/4)', opts).reason).toBe('not_reduced');
    expect(mathEquivalent('-1/2', '-2/4', opts).reason).toBe('not_reduced');
    expect(mathEquivalent('4', '4/1', opts).reason).toBe('not_reduced');
    expect(mathEquivalent('1/2', '1/2', opts).equivalent).toBe(true);
    expect(mathEquivalent('1/2', '0.5', opts).equivalent).toBe(true);
    expect(mathEquivalent('x/2', '(2x)/4', opts).equivalent).toBe(true);
  });
});

describe('BE-GRD-02 parsing and safety', () => {
  it('BE-GRD-02 rejects invalid or unsafe input instead of evaluating it', () => {
    for (const bad of [
      '',
      '2 +',
      'a = b = c',
      'import({}, {})',
      'evaluate("1")',
      'f(x) = x',
      '[1, 2]',
      'x.y',
      '"text"',
      'createUnit("foo")',
      '1 = ',
    ]) {
      expect(parseMath(bad), bad).toBeNull();
      expect(mathEquivalent('1', bad).reason).toBe('parse_error');
    }
  });

  it('BE-GRD-02 rejects huge powers and overlong input before exact evaluation', () => {
    const huge = [
      '9^9^9',
      '2^99999999',
      'pow(10, 10^6)',
      '((((9^9)^9)^9)^9)^9',
      '1/2^5000',
      // Float value is a finite 0 or near 1, but the exact fraction is enormous.
      '((0.1^1000)^1000)^100',
      '((0.1^1000)^1000)^30',
      '((1.0001^1000)^1000)^100',
    ];
    for (const bad of [...huge, `1+${'1+'.repeat(150)}1`]) {
      const started = Date.now();
      expect(parseMath(bad), bad).toBeNull();
      expect(mathEquivalent(bad, bad).reason).toBe('parse_error');
      expect(Date.now() - started, bad).toBeLessThan(500);
    }
    // Ordinary powers, and powers with variables, still work.
    expect(mathEquivalent('1024', '2^10').equivalent).toBe(true);
    expect(mathEquivalent('2^100 / 2^99', '2').equivalent).toBe(true);
    expect(mathEquivalent('x^2 * x^3', 'x^5').equivalent).toBe(true);
    expect(mathEquivalent('0.5^10', '1/1024').equivalent).toBe(true);
    expect(mathEquivalent('(2^10)^3', '2^30').equivalent).toBe(true);
  });

  it('BE-GRD-02 normalizes Spanish and unicode notation', () => {
    expect(normalizeMathInput(' 3,5 × 2 ')).toBe('3.5 * 2');
  });

  it('BE-GRD-02 a comma groups thousands and the dot is the decimal point', () => {
    expect(normalizeMathInput('1,500')).toBe('1500');
    expect(normalizeMathInput('12,345,678')).toBe('12345678');
    expect(normalizeMathInput('1,500.25')).toBe('1500.25');
    expect(normalizeMathInput('1.500')).toBe('1.500');
    expect(mathEquivalent('1500', '1,500').equivalent).toBe(true);
    expect(mathEquivalent('1500', '1.500').equivalent).toBe(false);
    expect(mathEquivalent('1.5', '1.500').equivalent).toBe(true);
    // Not a complete thousands group: still a decimal comma.
    expect(normalizeMathInput('1,5')).toBe('1.5');
    expect(normalizeMathInput('0,500')).toBe('0.500');
    expect(normalizeMathInput('1,5000')).toBe('1.5000');
    expect(normalizeMathInput('1 3/4')).toBe('(1+3/4)');
    expect(normalizeMathInput('√(x+1)')).toBe('sqrt(x+1)');
    expect(normalizeMathInput('log(10) + ln(2)')).toBe('log10(10) + log(2)');
  });
});

describe('BE-GRD-02 typed steps', () => {
  it('BE-GRD-02 a correct linear solution passes every step', () => {
    const r = checkMathSteps({
      start: '2x + 3 = 7',
      steps: ['2x = 7 - 3', '2x = 4', 'x = 2'],
      expected: '2',
    });
    expect(r.firstErrorIndex).toBeNull();
    expect(r.finalCorrect).toBe(true);
    expect(r.steps.every((s) => s.ok)).toBe(true);
  });

  it('BE-GRD-02 the first wrong step is located', () => {
    const r = checkMathSteps({
      start: '2x + 3 = 7',
      steps: ['2x = 7 + 3', 'x = 5'],
      expected: '2',
    });
    expect(r.firstErrorIndex).toBe(0);
    expect(r.steps.map((s) => s.ok)).toEqual([false, true]);
    expect(r.finalCorrect).toBe(false);
  });

  it('BE-GRD-02 expression rewriting without a start checks parse and chain', () => {
    const r = checkMathSteps({ steps: ['(x+1)^2', 'x^2 + 2x + 1', 'x^2 + 2x'] });
    expect(r.steps).toEqual([
      { index: 0, ok: true, reason: 'exact' },
      { index: 1, ok: true, reason: 'sampling' },
      { index: 2, ok: false, reason: 'not_equivalent' },
    ]);
    expect(r.finalCorrect).toBeNull();
    expect(checkMathSteps({ steps: ['2 +'] }).steps[0]).toEqual({
      index: 0,
      ok: false,
      reason: 'parse_error',
    });
  });

  it('BE-GRD-02 no steps with an expected answer is not correct', () => {
    expect(checkMathSteps({ steps: [], expected: '2' })).toEqual({
      steps: [],
      firstErrorIndex: null,
      finalCorrect: false,
    });
  });
});
