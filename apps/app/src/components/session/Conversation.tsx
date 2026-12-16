import type { TurnInput, UiQuestion } from '@tutoria/contracts';
import type { TFunction } from 'i18next';
import { useRef, useState, type ComponentRef } from 'react';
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
import { useCompletedMessageAnnouncement } from '@/features/session/use-announce';
import { useReduceMotion } from '@/lib/use-reduce-motion';

import MathText from './MathText';
import { hasMath } from './math-spans';
import {
  AssessmentCard,
  BreakCard,
  describeGrading,
  GradingResult,
  SafetyNotice,
  SummaryCard,
} from './SessionCards';

/** The native web view sizes itself to the message and does not scroll on its own. */
const MATH_DOM = { matchContents: true, scrollEnabled: false } as const;

export interface ConversationProps {
  view: Pick<SessionView, 'messages' | 'streaming' | 'pendingTurn'>;
  /** «Reintentar» on a failed turn: the same `clientTurnId` (M05-R18, M05-R19). */
  onRetry: () => void;
  /** The cards' actions (M05-R15, M05-R17). */
  actions?: CardActions;
}

export interface CardActions {
  /** «Descansar» on the break card: the same as «Pausa». */
  onRest: () => void;
  /** «Volver a Hoy» on the summary card. */
  onFinish: () => void;
  /** «Hacer la evaluación» (M06). */
  onStartAssessment: (topicId: string) => void;
}

const NO_ACTIONS: CardActions = {
  onRest: () => undefined,
  onFinish: () => undefined,
  onStartAssessment: () => undefined,
};

/**
 * The conversation (M05-R02, FE-SES-03): the student's and Frankie's messages, Frankie's text
 * while it streams, the state of the turn in flight, the grading results, safety notices and the
 * break, summary and assessment cards. Questions are answered in the dock; the whiteboard and the
 * pillar row have their own zones.
 */
export function Conversation({ view, onRetry, actions = NO_ACTIONS }: ConversationProps) {
  const { t } = useTranslation();
  const reduceMotion = useReduceMotion();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const questions = questionsById(view.messages);
  // Only the latest tutor message's cards have buttons; «Seguir un poco más» closes a break card.
  const lastTutor = [...view.messages].reverse().find((m) => m.role === 'tutor')?.key ?? null;
  const [closedBreaks, setClosedBreaks] = useState<ReadonlySet<string>>(() => new Set());
  const liveText = useCompletedMessageAnnouncement(view.messages, (grading) =>
    describeGrading(grading, t),
  );
  const turn = view.pendingTurn;
  const thinking =
    turn !== null &&
    (turn.status === 'sending' || turn.status === 'streaming') &&
    !view.streaming?.text;

  return (
    <View className="flex-1">
      {/* Web only: the completed message for screen readers (M05-R21). */}
      {liveText ? (
        <Text accessibilityLiveRegion="polite" style={VISUALLY_HIDDEN}>
          {liveText}
        </Text>
      ) : null}
      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerClassName="grow justify-end gap-s3 py-s2"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: !reduceMotion })}
      >
        {view.messages.map((message) => (
          <Message
            key={message.key}
            message={message}
            questions={questions}
            active={message.key === lastTutor && view.pendingTurn === null}
            breakClosed={closedBreaks.has(message.key)}
            onCloseBreak={() => setClosedBreaks((s) => new Set(s).add(message.key))}
            actions={actions}
          />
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
    </View>
  );
}

function Message({
  message,
  questions,
  active,
  breakClosed,
  onCloseBreak,
  actions,
}: {
  message: ConversationMessage;
  questions: Map<string, UiQuestion>;
  active: boolean;
  breakClosed: boolean;
  onCloseBreak: () => void;
  actions: CardActions;
}) {
  const { t } = useTranslation();
  if (message.role === 'student') {
    return (
      <>
        <Text className="max-w-[85%] self-end rounded-card bg-surface-3 px-s3 py-s2 font-sans text-body text-text">
          {studentText(message.input, message.content, questions, t)}
        </Text>
        {message.grading ? <GradingResult grading={message.grading} /> : null}
      </>
    );
  }
  if (message.role === 'system_event') {
    return message.content ? (
      <Text className="self-center font-sans text-caption text-text-3">{message.content}</Text>
    ) : null;
  }
  const text = message.content ? (
    message.safety ? (
      <SafetyNotice kind={message.safety}>
        <TutorText text={message.content} />
      </SafetyNotice>
    ) : (
      <TutorBubble text={message.content} />
    )
  ) : null;
  return (
    <>
      {text}
      {message.components.map((component, index) => {
        switch (component.kind) {
          case 'suggest_break':
            return breakClosed ? null : (
              <BreakCard
                key={index}
                active={active}
                onRest={actions.onRest}
                onKeepGoing={onCloseBreak}
              />
            );
          case 'session_summary':
            return (
              <SummaryCard
                key={index}
                summary={component}
                active={active}
                onBackToToday={actions.onFinish}
              />
            );
          case 'assessment_ready':
            return (
              <AssessmentCard
                key={index}
                component={component}
                onStart={actions.onStartAssessment}
              />
            );
          default:
            // Questions go to the dock, whiteboards to the board, pillar progress to the row.
            return null;
        }
      })}
    </>
  );
}

/** Frankie's text without the bubble, for the safety card. */
function TutorText({ text: raw }: { text: string }) {
  const text = stripLanguageMarks(raw);
  if (hasMath(text)) return <MathText text={text} dom={MATH_DOM} />;
  return <Text className="font-sans text-body text-text">{text}</Text>;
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
    <Text
      // While it streams the text changes per token: hidden from screen readers, which hear the
      // completed message once instead (M05-R21).
      importantForAccessibility={streaming ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={streaming}
      className="max-w-[92%] self-start rounded-card bg-surface-1 px-s3 py-s2 font-sans text-body text-text"
    >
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

/** Off screen but read by screen readers. */
const VISUALLY_HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  opacity: 0,
} as const;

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
