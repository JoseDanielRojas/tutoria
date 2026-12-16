import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import type { ConversationMessage, GradingResult } from './session-reducer';
import { speakable, stripLanguageMarks } from './speak-segments';

/**
 * M05-R21: a screen reader hears each completed tutor message once, not each token while it
 * streams, after the grading result of the answer it follows. Messages already there when the
 * screen opens (a resume) are not announced.
 *
 * iOS and Android announce through `AccessibilityInfo`. On web that call does nothing
 * (react-native-web), so the hook returns the text for a polite live region instead (empty on
 * native, so nothing is said twice).
 */
export function useCompletedMessageAnnouncement(
  messages: ConversationMessage[],
  describeGrading: (grading: GradingResult) => string,
): string {
  const [initial] = useState(() => new Set(messages.map((m) => m.key)));
  const latest = latestAnnouncement(messages, initial, describeGrading);
  const announcedKey = useRef<string | null>(null);
  const key = latest?.key ?? null;
  const text = latest?.text ?? '';

  useEffect(() => {
    if (Platform.OS === 'web' || !key || announcedKey.current === key) return;
    announcedKey.current = key;
    AccessibilityInfo.announceForAccessibility(text);
  }, [key, text]);

  return Platform.OS === 'web' ? text : '';
}

function latestAnnouncement(
  messages: ConversationMessage[],
  initial: ReadonlySet<string>,
  describeGrading: (grading: GradingResult) => string,
): { key: string; text: string } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || message.role !== 'tutor' || !message.content) continue;
    if (initial.has(message.key)) return null;
    const answer = messages[i - 1];
    const grading = answer?.role === 'student' && answer.grading ? answer.grading : null;
    const words = spoken(message.content);
    return { key: message.key, text: grading ? `${describeGrading(grading)} ${words}` : words };
  }
  return null;
}

/** The text as it should be heard: no language marks or Markdown, formulas in words. */
function spoken(text: string): string {
  return speakable(stripLanguageMarks(text)).trim();
}
