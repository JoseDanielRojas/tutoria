import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  createSpeaker,
  readAloudByDefault,
  readAloudStore,
  type ReadAloudStore,
  type Speaker,
} from './read-aloud';
import type { ConversationMessage } from './session-reducer';

export interface ReadAloudOptions {
  studentId: string;
  /** The topic's grade; null while it loads. */
  grade: number | null;
  /** The topic is in a language subject: English parts get the English voice (M05-R24). */
  detectLanguage: boolean;
  messages: ConversationMessage[];
  speaker?: Speaker;
  store?: ReadAloudStore;
}

export interface ReadAloud {
  /** Null until the grade or the saved choice is known. */
  enabled: boolean | null;
  toggle(): void;
  /** «Repetir en voz alta»: the last tutor message, whatever the toggle says (M05-R10). */
  repeat(): void;
  canRepeat: boolean;
  /** Before a turn is sent: Frankie stops talking. */
  stop(): void;
  /** Said once: an English part had to use the Spanish voice (M05-R24). */
  missingEnglishVoice: boolean;
}

/**
 * Read-aloud for the session (M05-R10, M05-R20, M05-R24): each tutor message is read once when it
 * completes, if the toggle is on. Messages already there when the screen opens (a resume) are not
 * read. Leaving the screen stops the voice.
 */
export function useReadAloud({
  studentId,
  grade,
  detectLanguage,
  messages,
  speaker: injected,
  store = readAloudStore,
}: ReadAloudOptions): ReadAloud {
  const speaker = useMemo(() => injected ?? createSpeaker(), [injected]);
  const [saved, setSaved] = useState<boolean | null | undefined>(undefined);
  const [missingEnglishVoice, setMissing] = useState(false);

  useEffect(() => {
    let alive = true;
    store.load(studentId).then(
      (value) => alive && setSaved(value),
      () => alive && setSaved(null),
    );
    return () => {
      alive = false;
    };
  }, [store, studentId]);

  const enabled =
    saved === undefined ? null : (saved ?? (grade === null ? null : readAloudByDefault(grade)));

  const tutorMessages = messages.filter((m) => m.role === 'tutor' && m.content);
  const last = tutorMessages[tutorMessages.length - 1] ?? null;

  const say = useCallback(
    (text: string) => {
      void speaker.speak(text, { detect: detectLanguage }).then(
        (result) => result.missingEnglishVoice && setMissing(true),
        () => undefined,
      );
    },
    [speaker, detectLanguage],
  );

  // The messages there on mount were read in an earlier visit, or never: they are not read now.
  const [spoken] = useState(() => new Set(tutorMessages.map((m) => m.key)));

  useEffect(() => {
    if (!last || spoken.has(last.key)) return;
    spoken.add(last.key);
    if (enabled) say(last.content);
  }, [last, enabled, say, spoken]);

  useEffect(() => () => speaker.stop(), [speaker]);

  return {
    enabled,
    toggle() {
      const next = !enabled;
      setSaved(next);
      if (!next) speaker.stop();
      void store.save(studentId, next).catch(() => undefined);
    },
    repeat() {
      if (last) say(last.content);
    },
    canRepeat: last !== null,
    stop: () => speaker.stop(),
    missingEnglishVoice,
  };
}
