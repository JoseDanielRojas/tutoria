import { splitMath } from '@/components/session/math-spans';

/**
 * What read-aloud says, in which language (M05-R24, design.md *Languages*). Pure: no speech here.
 *
 * - `:en[…]` / `:es[…]` marks, when the tutor's text has them, decide the language of their part.
 * - Otherwise, only in topics of a language subject (`english`), each sentence gets the language
 *   its common words point to; ties go to Spanish. In other topics everything is Spanish.
 * - Markdown marks are dropped and math is read as plain text («1/2», not `\frac{1}{2}`).
 */
export type SpeechLanguage = 'es' | 'en';

export interface SpeechSegment {
  text: string;
  language: SpeechLanguage;
}

const MARK = /:(es|en)\[([^\]]*)\]/g;

/** The tutor's text without language marks, for the screen. */
export function stripLanguageMarks(text: string): string {
  return text.replace(MARK, (_, _lang: string, inner: string) => inner);
}

export function speechSegments(text: string, { detect }: { detect: boolean }): SpeechSegment[] {
  const segments: SpeechSegment[] = [];
  const push = (raw: string, language: SpeechLanguage) => {
    const clean = speakable(raw);
    if (!clean) return;
    const last = segments[segments.length - 1];
    if (last && last.language === language) last.text = `${last.text} ${clean}`;
    else segments.push({ text: clean, language });
  };

  const marked = text.match(MARK) !== null;
  let rest = 0;
  for (const match of text.matchAll(MARK)) {
    const before = text.slice(rest, match.index);
    unmarked(before, detect && !marked, push);
    push(match[2] ?? '', match[1] === 'en' ? 'en' : 'es');
    rest = match.index + match[0].length;
  }
  unmarked(text.slice(rest), detect && !marked, push);
  return segments;
}

function unmarked(
  text: string,
  detect: boolean,
  push: (text: string, language: SpeechLanguage) => void,
) {
  if (!detect) {
    push(text, 'es');
    return;
  }
  for (const sentence of sentences(text)) push(sentence, detectLanguage(sentence));
}

/** Sentences, each with its closing punctuation; a leading «¿» or «¡» starts a new one. */
export function sentences(text: string): string[] {
  return (text.match(/[¿¡]?[^.!?¿¡]+(?:[.!?]+|$)/g) ?? []).map((s) => s.trim()).filter(Boolean);
}

// Short, frequent words that are clearly one language (none shared: «a», «me», «no» are left out).
const ES = new Set(
  (
    'el la los las un una unos unas y o pero porque que qué de del al en con por para es son está ' +
    'están muy bien sí tu tú yo mi su sus ahora vamos dime di repite cómo como cuál cuántos cuando ' +
    'dónde también aquí eso esto esta este estos hay tiene tienes hacer dice decir otra otro más ' +
    'menos todo nada gracias hola correcto casi mira veamos significa palabra'
  ).split(' '),
);
const EN = new Set(
  (
    'the an and or but because that what of in on with for is are am was were be it this these ' +
    'those you your he she they we i my his her our their now say repeat how which when where ' +
    'too here there have has do does can like likes go goes good very yes hello thank thanks please ' +
    'word words sentence read listen apple apples dog cat'
  ).split(' '),
);

export function detectLanguage(sentence: string): SpeechLanguage {
  let es = 0;
  let en = 0;
  for (const word of sentence.toLowerCase().match(/[a-záéíóúüñ']+/g) ?? []) {
    if (ES.has(word)) es += 1;
    if (EN.has(word)) en += 1;
  }
  if (/[ñáéíóú¿¡]/i.test(sentence)) es += 1;
  return en > es ? 'en' : 'es';
}

/** Text a voice can read: no Markdown marks, math as plain text, single spaces. */
export function speakable(text: string): string {
  return splitMath(text)
    .map((span) => (span.kind === 'math' ? mathAsText(span.value) : span.value))
    .join('')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mathAsText(latex: string): string {
  return latex
    .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\(times|cdot)/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, '')
    .trim();
}
