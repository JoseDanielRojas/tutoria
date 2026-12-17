import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';

import { speechActivity } from './lip-sync';
import { speechSegments, type SpeechLanguage } from './speak-segments';

interface SpeakOptions {
  language?: string;
  voice?: string;
  onStart?: () => void;
  /** Native: `{ charIndex }`. Web: the browser's boundary event (also `charIndex`, plus `name`). */
  onBoundary?: (event: { charIndex: number; name?: string }) => void;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: (error: Error) => void;
}

/** The part of `expo-speech` read-aloud uses; tests pass a fake. */
export interface SpeechApi {
  speak(text: string, options?: SpeakOptions): void;
  stop(): Promise<void>;
  getAvailableVoicesAsync(): Promise<{ identifier: string; language: string }[]>;
}

export interface Speaker {
  /**
   * Stops what is being read and reads `text` (M05-R10, M05-R20), each part in its language when
   * `detect` (M05-R24). Resolves `missingEnglishVoice` when English parts had to use the Spanish
   * voice. Never logs the text (M05-R22).
   */
  speak(text: string, options: { detect: boolean }): Promise<{ missingEnglishVoice: boolean }>;
  stop(): void;
}

// Costa Rica first, then Latin American, then Spain; US then UK English (design.md *Languages*).
const PREFERRED: Record<SpeechLanguage, string[]> = {
  es: ['es-CR', 'es-419', 'es-MX', 'es-US', 'es-ES'],
  en: ['en-US', 'en-GB'],
};

interface Voice {
  language: string;
  voice?: string;
}

export function createSpeaker(speech: SpeechApi = Speech): Speaker {
  let voices: Promise<Record<SpeechLanguage, Voice | null>> | null = null;

  const pickVoices = () => {
    voices ??= speech.getAvailableVoicesAsync().then(
      (list) => ({ es: pick(list, 'es'), en: pick(list, 'en') }),
      () => ({ es: null, en: null }),
    );
    return voices;
  };

  return {
    async speak(text, { detect }) {
      void speech.stop();
      const found = await pickVoices();
      // With no voice list (some web browsers), the language alone picks the voice.
      const known = found.es !== null || found.en !== null;
      const es = found.es ?? { language: PREFERRED.es[0] ?? 'es' };
      const en = found.en ?? (known ? null : { language: PREFERRED.en[0] ?? 'en' });
      let missingEnglishVoice = false;
      const segments = speechSegments(text, { detect });
      segments.forEach((segment, index) => {
        let voice = segment.language === 'en' ? en : es;
        if (!voice) {
          missingEnglishVoice = true;
          voice = es;
        }
        // SPIKE (X01-R18): the avatar's mouth follows each part while it is spoken.
        const end = () => speechActivity.emit({ type: 'end' });
        speech.speak(segment.text, {
          ...(voice.voice
            ? { language: voice.language, voice: voice.voice }
            : { language: voice.language }),
          onStart: () => speechActivity.emit({ type: 'start', text: segment.text }),
          // Word starts keep the mouth in step with the voice; sentence events are ignored.
          onBoundary: (event) => {
            if (event.name !== undefined && event.name !== 'word') return;
            speechActivity.emit({ type: 'word', charIndex: event.charIndex });
          },
          onDone: index === segments.length - 1 ? end : undefined,
          onStopped: end,
          onError: end,
        });
      });
      return { missingEnglishVoice };
    },
    stop() {
      void speech.stop();
    },
  };
}

function pick(list: { identifier: string; language: string }[], language: SpeechLanguage) {
  const normal = list.map((v) => ({ ...v, language: v.language.replace('_', '-') }));
  for (const wanted of PREFERRED[language]) {
    const match = normal.find((v) => v.language.toLowerCase() === wanted.toLowerCase());
    if (match) return { language: match.language, voice: match.identifier };
  }
  const any = normal.find((v) => v.language.toLowerCase().startsWith(`${language}-`));
  return any ? { language: any.language, voice: any.identifier } : null;
}

/** The read-aloud toggle, per student on this device (M05-R20, FE-SES-11). Holds only an id. */
export interface ReadAloudStore {
  load(studentId: string): Promise<boolean | null>;
  save(studentId: string, on: boolean): Promise<void>;
}

interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const key = (studentId: string) => `tutoria.student.${studentId}.read-aloud`;

export function createReadAloudStore(storage: KeyValue): ReadAloudStore {
  return {
    async load(studentId) {
      const value = await storage.getItem(key(studentId));
      return value === null ? null : value === '1';
    },
    async save(studentId, on) {
      await storage.setItem(key(studentId), on ? '1' : '0');
    },
  };
}

export const readAloudStore = createReadAloudStore(AsyncStorage);

/** Grades 1-3 hear Frankie by default (M05-R20); older students turn it on themselves. */
export function readAloudByDefault(grade: number | null): boolean {
  return grade !== null && grade <= 3;
}
