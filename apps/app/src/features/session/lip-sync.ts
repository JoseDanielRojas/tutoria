import { useEffect, useState } from 'react';

/**
 * SPIKE (X01-R18, spec PR #74, not approved yet): approximate lip movement from the text being
 * read aloud. Device voices do not report phonemes, so the mouth follows a schedule built from the
 * letters, started and stopped by the speech events. Nothing here is logged.
 */

export interface VisemeStep {
  viseme: number;
  ms: number;
}

const LETTER_MS = 60;
const SPACE_MS = 120;
const STOP_MS = 300;

/** Spanish letters → the 10 mouths of the Rive file (design.md *Lip movement*). */
export function textToVisemes(text: string): VisemeStep[] {
  const steps: VisemeStep[] = [];
  const push = (viseme: number, ms: number) => {
    const last = steps[steps.length - 1];
    if (last && last.viseme === viseme) last.ms += ms;
    else steps.push({ viseme, ms });
  };
  const s = text.toLowerCase();
  for (let i = 0; i < s.length; i++) {
    const c = s[i] ?? '';
    const next = s[i + 1] ?? '';
    if (/[.!?¡¿;:]/.test(c)) push(0, STOP_MS);
    else if (/[\s,]/.test(c)) push(0, SPACE_MS);
    else if (/[aá]/.test(c)) push(1, LETTER_MS);
    else if (/[eéií]/.test(c)) push(2, LETTER_MS);
    else if (/[oó]/.test(c)) push(3, LETTER_MS);
    else if (/[uúü]/.test(c)) push(4, LETTER_MS);
    else if (/[mbpv]/.test(c)) push(5, LETTER_MS);
    else if (c === 'f') push(6, LETTER_MS);
    else if (/[ltdnñ]/.test(c)) push(7, LETTER_MS);
    else if (c === 'c' && next === 'h') {
      push(8, LETTER_MS);
      i++;
    } else if (c === 'l' && next === 'l') push(8, LETTER_MS);
    else if (c === 'y') push(/[aeiouáéíóú]/.test(next) ? 8 : 2, LETTER_MS);
    else if (c === 'c') push(/[eiéí]/.test(next) ? 8 : 9, LETTER_MS);
    else if (/[szx]/.test(c)) push(8, LETTER_MS);
    else if (/[rjgkq]/.test(c)) push(9, LETTER_MS);
    else if (/[0-9]/.test(c)) push(1, LETTER_MS);
    // h and anything else: no mouth of its own.
  }
  push(0, 0);
  return steps;
}

type SpeechEvent = { type: 'start'; text: string } | { type: 'end' };
type Listener = (event: SpeechEvent) => void;

const listeners = new Set<Listener>();

/** Read-aloud reports here when a part starts and when the voice stops. */
export const speechActivity = {
  emit(event: SpeechEvent) {
    listeners.forEach((listener) => listener(event));
  },
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** The mouth to show while Frankie speaks; rest when silent or when `enabled` is false. */
export function useLipSync(enabled: boolean): { talking: boolean; viseme: number } {
  const [mouth, setMouth] = useState({ talking: false, viseme: 0 });

  useEffect(() => {
    if (!enabled) {
      setMouth({ talking: false, viseme: 0 });
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clear = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const play = (steps: VisemeStep[], index: number) => {
      const step = steps[index];
      if (!step) return;
      setMouth({ talking: true, viseme: step.viseme });
      timer = setTimeout(() => play(steps, index + 1), step.ms);
    };
    const unsubscribe = speechActivity.subscribe((event) => {
      clear();
      if (event.type === 'start') play(textToVisemes(event.text), 0);
      else setMouth({ talking: false, viseme: 0 });
    });
    return () => {
      clear();
      unsubscribe();
    };
  }, [enabled]);

  return mouth;
}
