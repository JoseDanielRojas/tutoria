/**
 * Finds the math in a tutor message or a whiteboard text (M05-R06, design.md *InlineMath*), with
 * no dependency, so native code can tell whether a message needs the math web view without
 * loading KaTeX.
 *
 * Delimiters: `\(…\)` and `$…$` inline, `\[…\]` and `$$…$$` on their own line. A single `$`
 * opens math only when the next character is not a space and the closing `$` is not preceded by a
 * space nor followed by a digit, so «cuesta $5 y $10» stays text (the pandoc rule).
 */
export type MathSpan =
  { kind: 'text'; value: string } | { kind: 'math'; value: string; display: boolean };

const DISPLAY_DELIMS: readonly [string, string][] = [
  ['$$', '$$'],
  ['\\[', '\\]'],
];

export function splitMath(text: string): MathSpan[] {
  const spans: MathSpan[] = [];
  let buffer = '';
  let i = 0;

  const pushText = () => {
    if (buffer) spans.push({ kind: 'text', value: buffer });
    buffer = '';
  };

  while (i < text.length) {
    // An escaped dollar is a dollar.
    if (text.startsWith('\\$', i)) {
      buffer += '$';
      i += 2;
      continue;
    }

    const display = DISPLAY_DELIMS.find(([open]) => text.startsWith(open, i));
    if (display) {
      const [open, close] = display;
      const end = text.indexOf(close, i + open.length);
      const value = end === -1 ? '' : text.slice(i + open.length, end).trim();
      if (value) {
        pushText();
        spans.push({ kind: 'math', value, display: true });
        i = end + close.length;
        continue;
      }
    }

    if (text.startsWith('\\(', i)) {
      const end = text.indexOf('\\)', i + 2);
      const value = end === -1 ? '' : text.slice(i + 2, end).trim();
      if (value) {
        pushText();
        spans.push({ kind: 'math', value, display: false });
        i = end + 2;
        continue;
      }
    }

    if (text[i] === '$') {
      const end = closingDollar(text, i + 1);
      if (end !== -1) {
        pushText();
        spans.push({ kind: 'math', value: text.slice(i + 1, end), display: false });
        i = end + 1;
        continue;
      }
    }

    buffer += text[i];
    i += 1;
  }
  pushText();
  return spans;
}

/** Whether `text` has any math at all: the cheap check before choosing a renderer. */
export function hasMath(text: string): boolean {
  return splitMath(text).some((span) => span.kind === 'math');
}

function closingDollar(text: string, from: number): number {
  const first = text[from];
  if (first === undefined || /\s/.test(first) || first === '$') return -1;
  for (let j = from; j < text.length; j += 1) {
    if (text[j] === '\n') return -1;
    if (text[j] === '\\') {
      j += 1;
      continue;
    }
    if (text[j] !== '$') continue;
    const before = text[j - 1] ?? '';
    const after = text[j + 1] ?? '';
    if (/\s/.test(before) || /\d/.test(after)) return -1;
    return j;
  }
  return -1;
}
