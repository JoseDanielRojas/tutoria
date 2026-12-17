import {
  createReadAloudStore,
  createSpeaker,
  readAloudByDefault,
  type SpeechApi,
} from './read-aloud';

function fakeSpeech(voices: { identifier: string; language: string }[]) {
  const said: { text: string; options: unknown }[] = [];
  const speech: SpeechApi = {
    // Only the voice choice; the speech callbacks drive the avatar's mouth (spike, X01-R18).
    speak: (text, options) =>
      void said.push({
        text,
        options: options?.voice
          ? { language: options.language, voice: options.voice }
          : { language: options?.language },
      }),
    stop: jest.fn(async () => undefined),
    getAvailableVoicesAsync: jest.fn(async () => voices),
  };
  return { speech, said };
}

describe('M05-R24 voices', () => {
  it('reads each part with its voice, Costa Rica and US first', async () => {
    const { speech, said } = fakeSpeech([
      { identifier: 'es-es-1', language: 'es-ES' },
      { identifier: 'es-cr-1', language: 'es_CR' },
      { identifier: 'en-gb-1', language: 'en-GB' },
      { identifier: 'en-us-1', language: 'en-US' },
    ]);
    const result = await createSpeaker(speech).speak('Muy bien. Now say: I like apples.', {
      detect: true,
    });
    expect(said).toEqual([
      { text: 'Muy bien.', options: { language: 'es-CR', voice: 'es-cr-1' } },
      { text: 'Now say: I like apples.', options: { language: 'en-US', voice: 'en-us-1' } },
    ]);
    expect(result).toEqual({ missingEnglishVoice: false });
    expect(speech.stop).toHaveBeenCalled();
  });

  it('uses the Spanish voice for English parts when no English voice is installed, and says so', async () => {
    const { speech, said } = fakeSpeech([{ identifier: 'es-mx', language: 'es-MX' }]);
    const result = await createSpeaker(speech).speak('Hola. This is my dog.', { detect: true });
    expect(said.map((s) => s.options)).toEqual([
      { language: 'es-MX', voice: 'es-mx' },
      { language: 'es-MX', voice: 'es-mx' },
    ]);
    expect(result).toEqual({ missingEnglishVoice: true });
  });

  it('with no voice list (some browsers), lets the language pick the voice', async () => {
    const { speech, said } = fakeSpeech([]);
    await createSpeaker(speech).speak('Hola. This is my dog.', { detect: true });
    expect(said.map((s) => s.options)).toEqual([{ language: 'es-CR' }, { language: 'en-US' }]);
  });

  it('asks for the voice list once', async () => {
    const { speech } = fakeSpeech([]);
    const speaker = createSpeaker(speech);
    await speaker.speak('Uno.', { detect: false });
    await speaker.speak('Dos.', { detect: false });
    expect(speech.getAvailableVoicesAsync).toHaveBeenCalledTimes(1);
  });
});

describe('M05-R20 the read-aloud choice', () => {
  it('is on by default for grades 1-3 only', () => {
    expect([1, 2, 3, 4, 6].map(readAloudByDefault)).toEqual([true, true, true, false, false]);
    expect(readAloudByDefault(null)).toBe(false);
  });

  it('is saved per student, under a key with the id only', async () => {
    const data = new Map<string, string>();
    const store = createReadAloudStore({
      getItem: async (k) => data.get(k) ?? null,
      setItem: async (k, v) => void data.set(k, v),
    });
    expect(await store.load('s1')).toBeNull();
    await store.save('s1', false);
    expect(await store.load('s1')).toBe(false);
    expect(await store.load('s2')).toBeNull();
    expect([...data.keys()]).toEqual(['tutoria.student.s1.read-aloud']);
  });
});
