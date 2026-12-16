import { detectLanguage, sentences, speechSegments, stripLanguageMarks } from './speak-segments';

describe('M05-AC13 read-aloud languages', () => {
  it('reads Spanish with the Spanish voice and English sentences with the English one', () => {
    expect(speechSegments('Muy bien. Now say: *I like apples*.', { detect: true })).toEqual([
      { text: 'Muy bien.', language: 'es' },
      { text: 'Now say: I like apples.', language: 'en' },
    ]);
  });

  it('reads everything in Spanish outside a language subject', () => {
    expect(speechSegments('Muy bien. Now say: *I like apples*.', { detect: false })).toEqual([
      { text: 'Muy bien. Now say: I like apples.', language: 'es' },
    ]);
  });

  it('follows the language marks when the text has them, with no guessing', () => {
    expect(
      speechSegments('Repite conmigo: :en[The dog is big.] ¿Lo dijiste?', { detect: true }),
    ).toEqual([
      { text: 'Repite conmigo:', language: 'es' },
      { text: 'The dog is big.', language: 'en' },
      { text: '¿Lo dijiste?', language: 'es' },
    ]);
  });

  it('joins neighbouring sentences in the same language', () => {
    expect(
      speechSegments('Hola. ¿Cómo estás? This is my cat. It is black.', { detect: true }),
    ).toEqual([
      { text: 'Hola. ¿Cómo estás?', language: 'es' },
      { text: 'This is my cat. It is black.', language: 'en' },
    ]);
  });
});

describe('M05-R24 speakable text', () => {
  it('drops the marks from the screen text', () => {
    expect(stripLanguageMarks('Di :en[apple] otra vez')).toBe('Di apple otra vez');
  });

  it('reads math as plain text', () => {
    expect(speechSegments('Mira: $\\frac{1}{2} = \\frac{2}{4}$', { detect: false })).toEqual([
      { text: 'Mira: 1/2 = 2/4', language: 'es' },
    ]);
    expect(speechSegments('$3 \\times 4$', { detect: false })).toEqual([
      { text: '3 × 4', language: 'es' },
    ]);
  });

  it('says nothing for empty text', () => {
    expect(speechSegments('  ** ', { detect: true })).toEqual([]);
  });

  it('splits sentences and lets ties go to Spanish', () => {
    expect(sentences('¡Muy bien! ¿Seguimos? Sí.')).toEqual(['¡Muy bien!', '¿Seguimos?', 'Sí.']);
    expect(detectLanguage('OK.')).toBe('es');
    expect(detectLanguage('Apple.')).toBe('en');
  });
});
