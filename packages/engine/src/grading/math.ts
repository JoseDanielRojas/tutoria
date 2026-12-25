// Deterministic math grading (specs/backend.md §7, BE-GRD-02; re-check for BE-GRD-03).
// Answers and each typed step are parsed with mathjs; equivalence via exact fractions,
// symbolic simplification and numeric sampling. Never relies on the model.
import { all, create } from 'mathjs';
import type { MathNode } from 'mathjs';

/* v8 ignore next -- `all` is always defined at runtime; the guard narrows its declared type */
if (!all) throw new Error('mathjs factories unavailable');
const math = create(all, {});
const fractionMath = create(all, { number: 'Fraction' });

/** Functions a student expression may call. Anything else is rejected before evaluation. */
const ALLOWED_FUNCTIONS = new Set([
  'sqrt',
  'cbrt',
  'nthRoot',
  'abs',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'log',
  'log10',
  'log2',
  'exp',
  'pow',
]);
const CONSTANTS = new Set(['pi', 'e']);

/** Normalize how students type math (Spanish conventions, unicode operators). */
export const normalizeMathInput = (raw: string): string =>
  raw
    .trim()
    .replace(/[×·∙⋅]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/√\s*(\d+(?:\.\d+)?|[a-zA-Z])/g, 'sqrt($1)')
    .replace(/√/g, 'sqrt')
    // Thousands comma (Jose, 2026-12-25): "1,500" and "12,345,678" are whole numbers. Only
    // complete groups of 3 digits after a first group that does not start with 0.
    .replace(
      /(?<![\d.,])([1-9]\d{0,2})((?:,\d{3})+)(?![\d,])/g,
      (_m, head: string, groups: string) => `${head}${groups.replace(/,/g, '')}`,
    )
    // Any other comma between digits is a decimal comma: "0,5" -> "0.5", "1,25" -> "1.25".
    // The dot is always the decimal point: "1.500" is 1.5.
    .replace(/(\d),(\d)/g, '$1.$2')
    // Mixed numbers: "2 1/2" -> "(2+1/2)"
    .replace(/(\d+)\s+(\d+)\s*\/\s*(\d+)/g, '($1+$2/$3)')
    // Spanish function names; school "log" is base 10, "ln" is natural.
    .replace(/\bsen\s*\(/g, 'sin(')
    .replace(/\blog\s*\(/g, 'log10(')
    .replace(/\bln\s*\(/g, 'log(');

type Parsed = { kind: 'expr'; node: MathNode } | { kind: 'equation'; lhs: MathNode; rhs: MathNode };

const isSafe = (node: MathNode): boolean => {
  let safe = true;
  node.traverse((n, _path, parent) => {
    if (math.isConstantNode(n)) {
      if (typeof n.value !== 'number') safe = false;
    } else if (math.isSymbolNode(n)) {
      const isFnName = parent !== null && math.isFunctionNode(parent) && parent.fn === n;
      if (isFnName) {
        if (!ALLOWED_FUNCTIONS.has(n.name)) safe = false;
      } else if (!CONSTANTS.has(n.name) && n.name in math) {
        safe = false; // a mathjs builtin used as a value (e.g. "import")
      }
    } else if (!math.isOperatorNode(n) && !math.isParenthesisNode(n) && !math.isFunctionNode(n)) {
      safe = false; // assignments, accessors, objects, matrices, blocks...
    }
  });
  return safe;
};

/** Longest input accepted. School answers and steps are far shorter. */
export const MAX_MATH_INPUT_LENGTH = 200;
/** Largest exponent accepted in a power whose exponent is a constant expression. */
export const MAX_EXPONENT = 1000;
/** Largest estimated size, in decimal digits, of an exact fraction built by a constant power. */
export const MAX_EXACT_DIGITS = 10_000;

const isPower = (n: MathNode): MathNode[] | null => {
  if (math.isOperatorNode(n) && n.op === '^') return n.args;
  if (math.isFunctionNode(n) && n.fn.name === 'pow') return n.args;
  return null;
};

const hasFreeSymbol = (node: MathNode): boolean =>
  node.filter((n, _path, parent) => {
    if (!math.isSymbolNode(n) || CONSTANTS.has(n.name)) return false;
    return !(parent !== null && math.isFunctionNode(parent) && parent.fn === n);
  }).length > 0;

/** Digits of a numeric literal as an exact fraction: numerator plus a 10^k denominator. */
const literalDigits = (value: number): number => {
  const text = String(Math.abs(value));
  const exp = /e([+-]\d+)$/.exec(text);
  if (exp) return 17 + Math.abs(Number(exp[1]));
  const [whole = '', fraction = ''] = text.split('.');
  return whole.length + 2 * fraction.length;
};

/**
 * Upper estimate of how many decimal digits (numerator + denominator) the exact fraction of
 * a constant subtree can have. A power multiplies its base's digits by the exponent, across
 * every level, so ((0.1^1000)^1000)^100 is caught even though its float value is a finite 0.
 * Irrational parts (sqrt, sin, pi...) are compared numerically, so they count as a float.
 */
const exactDigits = (n: MathNode): number => {
  if (math.isParenthesisNode(n)) return exactDigits(n.content);
  if (math.isConstantNode(n)) return typeof n.value === 'number' ? literalDigits(n.value) : 17;
  const power = isPower(n);
  if (power) {
    const [base, exponent] = power;
    if (!base || !exponent) return Infinity;
    try {
      const e: unknown = math.evaluate(exponent.toString());
      if (typeof e !== 'number' || !Number.isFinite(e)) return Infinity;
      return Math.max(1, exactDigits(base)) * Math.max(1, Math.abs(e));
    } catch {
      return Infinity;
    }
  }
  if (math.isOperatorNode(n)) return n.args.reduce((sum, a) => sum + exactDigits(a), 0);
  return 17; // functions and constants: evaluated as floats
};

/**
 * Exact evaluation uses BigInt fractions, so a power like 9^9^9 would block the process
 * for seconds. Reject any constant power whose exponent is above MAX_EXPONENT, whose value
 * overflows a float, or whose exact fraction would exceed MAX_EXACT_DIGITS. Powers with
 * variables are only ever evaluated with floats.
 */
const hasHugePower = (node: MathNode): boolean =>
  node
    .filter((n) => isPower(n) !== null)
    .some((n) => {
      const [base, exponent] = isPower(n) ?? [];
      if (!base || !exponent || hasFreeSymbol(n)) return false;
      try {
        const e: unknown = math.evaluate(exponent.toString());
        const v: unknown = math.evaluate(n.toString());
        if (typeof e !== 'number' || typeof v !== 'number') return true;
        return (
          Math.abs(e) > MAX_EXPONENT || !Number.isFinite(v) || exactDigits(n) > MAX_EXACT_DIGITS
        );
      } catch {
        return true;
      }
    });

const parseExpr = (s: string): MathNode | null => {
  if (s.trim() === '' || s.length > MAX_MATH_INPUT_LENGTH) return null;
  try {
    const node = math.parse(s);
    return isSafe(node) && !hasHugePower(node) ? node : null;
  } catch {
    return null;
  }
};

/** Parse a student expression or equation ("2x + 3 = 7"). Returns null if invalid or unsafe. */
export const parseMath = (raw: string): Parsed | null => {
  const s = normalizeMathInput(raw);
  const parts = s.split('=');
  if (parts.length > 2) return null;
  if (parts.length === 2) {
    const lhs = parseExpr(parts[0] ?? '');
    const rhs = parseExpr(parts[1] ?? '');
    return lhs && rhs ? { kind: 'equation', lhs, rhs } : null;
  }
  const node = parseExpr(s);
  return node ? { kind: 'expr', node } : null;
};

const variablesOf = (...nodes: MathNode[]): string[] => {
  const names = new Set<string>();
  for (const node of nodes) {
    node.traverse((n, _path, parent) => {
      if (!math.isSymbolNode(n)) return;
      if (parent !== null && math.isFunctionNode(parent) && parent.fn === n) return;
      if (!CONSTANTS.has(n.name)) names.add(n.name);
    });
  }
  return [...names].sort();
};

const toReal = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (math.isFraction(value)) return Number(value.valueOf());
  return null; // complex, matrices, units...
};

const evalReal = (node: MathNode, scope: Record<string, number>): number | null => {
  try {
    return toReal(node.evaluate(scope));
  } catch {
    return null;
  }
};

const close = (a: number, b: number, tolerance: number): boolean =>
  Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));

/** Deterministic sample points per variable (no randomness: the engine is pure). */
const SAMPLE_VALUES = [0.37, 1.91, -2.43, 3.17, -0.83, 2.71, -3.59, 4.13, 0.61, -1.27];
const MIN_VALID_SAMPLES = 5;

const samples = (vars: readonly string[]): Record<string, number>[] =>
  SAMPLE_VALUES.map((_, i) =>
    Object.fromEntries(
      vars.map((v, j) => [v, SAMPLE_VALUES[(i + j * 3) % SAMPLE_VALUES.length] ?? 0]),
    ),
  );

export type MathCheckReason =
  'exact' | 'numeric' | 'symbolic' | 'sampling' | 'not_equivalent' | 'not_reduced' | 'parse_error';

export interface MathCheck {
  equivalent: boolean;
  reason: MathCheckReason;
}

export interface MathCheckOptions {
  /** Relative tolerance for non-exact numeric comparisons. */
  tolerance?: number;
  /** The answer must be written as a reduced fraction (e.g. "simplifica 2/4"). */
  requireReducedFraction?: boolean;
}

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

/** Strip parentheses and a leading unary minus: "-(2/4)" -> "2/4". */
const unwrapSign = (node: MathNode): MathNode => {
  const inner = math.isParenthesisNode(node) ? node.content : node;
  if (math.isOperatorNode(inner) && inner.fn === 'unaryMinus' && inner.args[0]) {
    return unwrapSign(inner.args[0]);
  }
  return inner;
};

const integerConstant = (node: MathNode | undefined): number | null => {
  if (!node) return null;
  const n = unwrapSign(node);
  return math.isConstantNode(n) && Number.isInteger(Number(n.value)) ? Number(n.value) : null;
};

const isUnreducedFraction = (node: MathNode): boolean => {
  const n = unwrapSign(node);
  if (!math.isOperatorNode(n) || n.op !== '/') return false;
  const a = integerConstant(n.args[0]);
  const b = integerConstant(n.args[1]);
  return a !== null && b !== null && (gcd(a, b) !== 1 || b === 1);
};

const exprEquivalent = (a: MathNode, b: MathNode, tolerance: number): MathCheck => {
  const vars = variablesOf(a, b);
  if (vars.length === 0) {
    // Exact comparison with fractions when both sides are rational ("fractions compared exactly").
    try {
      const fa: unknown = fractionMath.evaluate(a.toString());
      const fb: unknown = fractionMath.evaluate(b.toString());
      if (math.isFraction(fa) && math.isFraction(fb)) {
        return { equivalent: fa.equals(fb), reason: fa.equals(fb) ? 'exact' : 'not_equivalent' };
      }
    } catch {
      // Irrational functions (sqrt, sin...) are not representable as fractions: compare numerically.
    }
    const va = evalReal(a, {});
    const vb = evalReal(b, {});
    if (va === null || vb === null) return { equivalent: false, reason: 'not_equivalent' };
    return close(va, vb, tolerance)
      ? { equivalent: true, reason: 'numeric' }
      : { equivalent: false, reason: 'not_equivalent' };
  }
  try {
    const diff = math.simplify(new math.OperatorNode('-', 'subtract', [a, b]));
    if (math.isConstantNode(diff) && Number(diff.value) === 0) {
      return { equivalent: true, reason: 'symbolic' };
    }
  } catch {
    // fall back to sampling
  }
  let valid = 0;
  for (const scope of samples(vars)) {
    const va = evalReal(a, scope);
    const vb = evalReal(b, scope);
    if (va === null || vb === null) continue;
    if (!close(va, vb, tolerance)) return { equivalent: false, reason: 'not_equivalent' };
    valid += 1;
  }
  return valid >= MIN_VALID_SAMPLES
    ? { equivalent: true, reason: 'sampling' }
    : { equivalent: false, reason: 'not_equivalent' };
};

/** Two equations are equivalent when (lhs1 - rhs1) = k · (lhs2 - rhs2) for a constant k ≠ 0. */
const equationEquivalent = (
  a: { lhs: MathNode; rhs: MathNode },
  b: { lhs: MathNode; rhs: MathNode },
  tolerance: number,
): MathCheck => {
  const vars = variablesOf(a.lhs, a.rhs, b.lhs, b.rhs);
  let ratio: number | null = null;
  let valid = 0;
  for (const scope of vars.length === 0 ? [{}] : samples(vars)) {
    const la = evalReal(a.lhs, scope);
    const ra = evalReal(a.rhs, scope);
    const lb = evalReal(b.lhs, scope);
    const rb = evalReal(b.rhs, scope);
    if (la === null || ra === null || lb === null || rb === null) continue;
    const da = la - ra;
    const db = lb - rb;
    const zeroA = close(da, 0, tolerance);
    const zeroB = close(db, 0, tolerance);
    if (zeroA !== zeroB) return { equivalent: false, reason: 'not_equivalent' };
    valid += 1;
    if (zeroA) continue;
    const r = da / db;
    if (ratio === null) ratio = r;
    else if (!close(ratio, r, tolerance)) return { equivalent: false, reason: 'not_equivalent' };
  }
  const enough = vars.length === 0 ? valid === 1 : valid >= MIN_VALID_SAMPLES;
  return enough
    ? { equivalent: true, reason: 'sampling' }
    : { equivalent: false, reason: 'not_equivalent' };
};

/** "x = 5" written for an expected "5": compare the value side. */
const solvedFor = (eq: { lhs: MathNode; rhs: MathNode }): MathNode | null => {
  if (math.isSymbolNode(eq.lhs) && !CONSTANTS.has(eq.lhs.name)) return eq.rhs;
  if (math.isSymbolNode(eq.rhs) && !CONSTANTS.has(eq.rhs.name)) return eq.lhs;
  return null;
};

/**
 * BE-GRD-02: is the student's `answer` mathematically equivalent to `expected`?
 * Handles numbers (exact for fractions), expressions (symbolic + sampling) and equations.
 */
export const mathEquivalent = (
  expected: string,
  answer: string,
  options: MathCheckOptions = {},
): MathCheck => {
  const tolerance = options.tolerance ?? 1e-9;
  const e = parseMath(expected);
  const a = parseMath(answer);
  if (!e || !a) return { equivalent: false, reason: 'parse_error' };

  if (e.kind === 'equation' && a.kind === 'equation') return equationEquivalent(e, a, tolerance);
  let eNode: MathNode | null = e.kind === 'expr' ? e.node : null;
  let aNode: MathNode | null = a.kind === 'expr' ? a.node : null;
  if (e.kind === 'equation') eNode = solvedFor(e);
  if (a.kind === 'equation') aNode = solvedFor(a);
  if (!eNode || !aNode) return { equivalent: false, reason: 'not_equivalent' };

  const result = exprEquivalent(eNode, aNode, tolerance);
  if (result.equivalent && options.requireReducedFraction && isUnreducedFraction(aNode)) {
    return { equivalent: false, reason: 'not_reduced' };
  }
  return result;
};

export interface MathStepCheck {
  index: number;
  ok: boolean;
  reason: MathCheckReason;
}

export interface MathStepsResult {
  steps: MathStepCheck[];
  /** Index of the first step that does not follow from the previous one, or null. */
  firstErrorIndex: number | null;
  /** Final step vs the expected answer, or null when no expected answer was given. */
  finalCorrect: boolean | null;
}

/**
 * BE-GRD-02: check a typed math procedure. Each step must be equivalent to the previous one
 * (the first step to `start`, the problem statement, when given); the last step is compared to
 * `expected`. Works for expression rewriting and for linear equation solving.
 */
export const checkMathSteps = (input: {
  steps: readonly string[];
  start?: string;
  expected?: string;
  options?: MathCheckOptions;
}): MathStepsResult => {
  const steps: MathStepCheck[] = [];
  let previous = input.start;
  input.steps.forEach((s, index) => {
    if (previous === undefined) {
      const parsed = parseMath(s) !== null;
      steps.push({ index, ok: parsed, reason: parsed ? 'exact' : 'parse_error' });
    } else {
      const check = mathEquivalent(previous, s, { tolerance: input.options?.tolerance });
      steps.push({ index, ok: check.equivalent, reason: check.reason });
    }
    previous = s;
  });
  const firstError = steps.find((s) => !s.ok);
  const lastStep = input.steps.at(-1);
  return {
    steps,
    firstErrorIndex: firstError ? firstError.index : null,
    finalCorrect:
      input.expected === undefined
        ? null
        : lastStep !== undefined &&
          mathEquivalent(input.expected, lastStep, input.options).equivalent,
  };
};
