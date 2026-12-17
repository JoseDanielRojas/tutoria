import { useEffect, useState } from 'react';

/**
 * SPIKE (X01-R18, spec PR #74, not approved yet): approximate lip movement from the text being
 * read aloud. Device voices do not report phonemes, so the mouth follows a schedule built from the
 * letters, started and stopped by the speech events. Nothing here is logged.
 */

export interface VisemeStep {
  viseme: number;
  ms: number;
  /** Index in the text of the first letter this mouth stands for, so a word boundary can find it. */
  at: number;
}

const LETTER_MS = 60;
const SPACE_MS = 120;
const STOP_MS = 300;

/** Spanish letters → the 10 mouths of the Rive file (design.md *Lip movement*). */
export function textToVisemes(text: string): VisemeStep[] {
  const steps: VisemeStep[] = [];
  let i = 0;
  const push = (viseme: number, ms: number) => {
    const last = steps[steps.length - 1];
    if (last && last.viseme === viseme) last.ms += ms;
    else steps.push({ viseme, ms, at: i });
  };
  const s = text.toLowerCase();
  for (; i < s.length; i++) {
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

export interface Mouth {
  talking: boolean;
  viseme: number;
}

export interface LipSyncClock {
  now(): number;
  after(ms: number, run: () => void): () => void;
}

const realClock: LipSyncClock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

// How far the measured voice speed may stretch or squeeze the letter timings.
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.5;
const PAUSE_MARGIN_MS = 400;

/**
 * Plays the mouths of the text being read. The letter timings are a guess, so each time the voice
 * reports the start of a word the player jumps to that word, and it rescales the remaining timings
 * by how fast the voice has really gone so far. Between words, once a word's mouths are played,
 * the mouth rests until the voice reaches the next word.
 */
export function createLipSyncPlayer(onMouth: (mouth: Mouth) => void, clock: LipSyncClock = realClock) {
  let steps: VisemeStep[] = [];
  let startedAt = 0;
  let scale = 1;
  let wordSync = false;
  let times: number[] | null = null;
  let cancel: (() => void) | null = null;

  const stopTimer = () => {
    cancel?.();
    cancel = null;
  };

  const play = (index: number) => {
    const step = steps[index];
    if (!step) return;
    const next = steps[index + 1];
    onMouth({ talking: true, viseme: step.viseme });
    if (times && next) {
      // Exact timings from the voice: each mouth starts when the voice reaches its letter.
      const due = (times[next.at] ?? times[times.length - 1] ?? 0) - (clock.now() - startedAt);
      cancel = clock.after(Math.max(0, due), () => play(index + 1));
      return;
    }
    // With word events, a pause (space, comma, stop) waits for the voice's next word; the extra
    // margin only matters when a voice skips a word event, so the mouth never freezes.
    const wait = wordSync && step.viseme === 0 && next ? PAUSE_MARGIN_MS : 0;
    cancel = clock.after(step.ms * scale + wait, () => play(index + 1));
  };

  const plannedUntil = (charIndex: number) =>
    steps.reduce((sum, step) => (step.at < charIndex ? sum + step.ms : sum), 0);

  return {
    /**
     * `charTimesMs`, when the voice gives it, holds the moment (ms from the start) each letter of
     * `text` is spoken, plus one last entry for the end; then the mouths follow it exactly.
     */
    start(text: string, charTimesMs?: number[]) {
      stopTimer();
      steps = textToVisemes(text);
      startedAt = clock.now();
      scale = 1;
      wordSync = false;
      times = charTimesMs && charTimesMs.length === text.length + 1 ? charTimesMs : null;
      play(0);
    },
    word(charIndex: number) {
      if (steps.length === 0 || times) return;
      stopTimer();
      wordSync = true;
      const planned = plannedUntil(charIndex);
      if (planned > 0) {
        const real = clock.now() - startedAt;
        scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, real / planned));
      }
      const index = steps.findIndex((step) => step.at >= charIndex && step.viseme !== 0);
      if (index >= 0) play(index);
    },
    end() {
      stopTimer();
      steps = [];
      onMouth({ talking: false, viseme: 0 });
    },
  };
}

type SpeechEvent =
  | { type: 'start'; text: string; charTimesMs?: number[] }
  | { type: 'word'; charIndex: number }
  | { type: 'end' };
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
    const player = createLipSyncPlayer(setMouth);
    const unsubscribe = speechActivity.subscribe((event) => {
      if (event.type === 'start') player.start(event.text, event.charTimesMs);
      else if (event.type === 'word') player.word(event.charIndex);
      else player.end();
    });
    return () => {
      unsubscribe();
      player.end();
    };
  }, [enabled]);

  return mouth;
}
