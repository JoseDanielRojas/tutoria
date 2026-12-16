import type { TurnInput, UiQuestion } from '@tutoria/contracts';
import type { TFunction } from 'i18next';
import { useRef, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import type {
  ConversationMessage,
  PendingTurn,
  SessionView,
  TurnFailure,
} from '@/features/session/session-reducer';
import { stripLanguageMarks } from '@/features/session/speak-segments';
import { useReduceMotion } from '@/lib/use-reduce-motion';

import MathText from './MathText';
import { hasMath } from './math-spans';

/** The native web view sizes itself to the message and does not scroll on its own. */
const MATH_DOM = { matchContents: true, scrollEnabled: false } as const;

export interface ConversationProps {
  view: Pick<SessionView, 'messages' | 'streaming' | 'pendingTurn'>;
  /** «Reintentar» on a failed turn: the same `clientTurnId` (M05-R18, M05-R19). */
  onRetry: () => void;
}

/**
 * The conversation (M05-R02, FE-SES-03): the student's and Frankie's messages, Frankie's text
 * while it streams, and the state of the turn in flight. Components (questions, grading, cards)
 * are rendered by later tasks; this shows the text.
 */
export function Conversation({ view, onRetry }: ConversationProps) {
  const { t } = useTranslation();
  const reduceMotion = useReduceMotion();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const questions = questionsById(view.messages);
  const turn = view.pendingTurn;
  const thinking =
    turn !== null &&
    (turn.status === 'sending' || turn.status === 'streaming') &&
    !view.streaming?.text;

  return (
    <ScrollView
      ref={scroll}
      className="flex-1"
      contentContainerClassName="grow justify-end gap-s3 py-s2"
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: !reduceMotion })}
    >
      {view.messages.map((message) => (
        <Message key={message.key} message={message} questions={questions} />
      ))}
      {view.streaming?.text ? (
        <TutorBubble text={view.streaming.text} streaming />
      ) : thinking ? (
        <Text
          accessibilityLabel={t('session.thinking')}
          className="self-start rounded-card bg-surface-1 px-s3 py-s2 font-sans text-body text-text-3"
        >
          …
        </Text>
      ) : null}
      {turn ? <TurnStatus turn={turn} onRetry={onRetry} /> : null}
    </ScrollView>
  );
}

function Message({
  message,
  questions,
}: {
  message: ConversationMessage;
  questions: Map<string, UiQuestion>;
}) {
  const { t } = useTranslation();
  if (message.role === 'student') {
    return (
      <Text className="max-w-[85%] self-end rounded-card bg-surface-3 px-s3 py-s2 font-sans text-body text-text">
        {studentText(message.input, message.content, questions, t)}
      </Text>
    );
  }
  if (message.role === 'system_event') {
    return message.content ? (
      <Text className="self-center font-sans text-caption text-text-3">{message.content}</Text>
    ) : null;
  }
  return message.content ? <TutorBubble text={message.content} /> : null;
}

function TutorBubble({ text: raw, streaming = false }: { text: string; streaming?: boolean }) {
  // Language marks steer read-aloud only (M05-R24); the screen shows their text.
  const text = stripLanguageMarks(raw);
  // A finished message with math renders it with KaTeX (M05-R06). While it streams the text stays
  // plain, so a half-written formula never shows and the web view is not reloaded per token.
  if (!streaming && hasMath(text)) {
    return (
      <View className="max-w-[92%] self-start rounded-card bg-surface-1 px-s3 py-s2">
        <MathText text={text} dom={MATH_DOM} />
      </View>
    );
  }
  return (
    <Text className="max-w-[92%] self-start rounded-card bg-surface-1 px-s3 py-s2 font-sans text-body text-text">
      {text}
      {streaming ? <Text className="text-progress">{CARET}</Text> : null}
    </Text>
  );
}

function TurnStatus({ turn, onRetry }: { turn: PendingTurn; onRetry: () => void }) {
  const { t } = useTranslation();
  if (turn.status === 'reconnecting') {
    return (
      <Text
        accessibilityLiveRegion="polite"
        className="self-center font-sans text-caption text-text-3"
      >
        {t('session.turn.reconnecting')}
      </Text>
    );
  }
  if (turn.status !== 'failed' || !turn.failure) return null;
  return (
    <View className="gap-s2">
      <Notice message={failureText(turn.failure, t)} />
      {turn.failure.retryable ? (
        <Button label={t('common.retry')} variant="outline" onPress={onRetry} />
      ) : null}
    </View>
  );
}

/** M05-R19: the calm message for a turn that could not finish. */
export function failureText(failure: TurnFailure, t: TFunction): string {
  if (failure.code === null) return t('session.turn.failed');
  if (failure.code === 'AI_BUDGET_EXCEEDED') return t('session.turn.budget');
  if (failure.code === 'RATE_LIMITED') return t('session.turn.rateLimited');
  return t('session.turn.error');
}

function questionsById(messages: ConversationMessage[]): Map<string, UiQuestion> {
  const map = new Map<string, UiQuestion>();
  for (const message of messages) {
    for (const component of message.components) {
      if (component.kind === 'question') map.set(component.questionId, component);
    }
  }
  return map;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRST';

/** Decorative: the cursor after Frankie's text while it streams. */
const CARET = ' ▍';

/** What the student's bubble says: their text, the help they asked for, or the options chosen. */
export function studentText(
  input: TurnInput | null,
  content: string,
  questions: Map<string, UiQuestion>,
  t: TFunction,
): string {
  if (!input) return content;
  switch (input.kind) {
    case 'text':
      return input.text;
    case 'help':
      return t(`session.student.help.${input.action}`);
    case 'photo':
      return t('session.student.photo');
    case 'choice': {
      const options = questions.get(input.questionId)?.options ?? [];
      const chosen = input.optionIds.map((optionId) => {
        const index = options.findIndex((o) => o.id === optionId);
        const option = options[index];
        return option ? `${LETTERS[index] ?? ''} · ${option.text}` : optionId;
      });
      const picked = chosen.join(', ');
      return input.justification ? `${picked}\n${input.justification}` : picked;
    }
    default:
      return content || t('session.student.answer');
  }
}
