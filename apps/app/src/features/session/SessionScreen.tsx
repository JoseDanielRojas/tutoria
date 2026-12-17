import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { TurnInput } from '@tutoria/contracts';

import { appM5 } from '@/api/app';
import type { M3Api } from '@/api/m3';
import { AnswerDock } from '@/components/session/AnswerDock';
import { BoardPanel } from '@/components/session/BoardPanel';
import { Conversation, type CardActions } from '@/components/session/Conversation';
import { HelpBar } from '@/components/session/HelpBar';
import { PillarRow } from '@/components/session/PillarRow';
import { SessionTopBar } from '@/components/session/SessionTopBar';
import { TutorAvatar } from '@/components/tutor/TutorAvatar';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { useStudentSubjects, useTopic } from '@/features/materials/materials-api';
import { nightSky } from '@/theme/effects';
import { breakpoints, colors } from '@/theme/tokens';

import type { ReadAloudStore, Speaker } from './read-aloud';
import {
  isTurnInFlight,
  selectAvatar,
  type SessionAction,
  type SessionView,
} from './session-reducer';
import { useAvatarPlacement } from './spike-placement';
import type { TurnRunner } from './turn-runner';
import { useReadAloud } from './use-read-aloud';
import { useTutoringSession, type SessionApiOptions } from './use-session';

export interface SessionScreenProps extends SessionApiOptions {
  sessionId: string;
  /** «Pausa»: back to Hoy, no request; «Continuar» resumes it (M05-R15). */
  onPause: () => void;
  /** From the load error and the summary card. */
  onBackToToday: () => void;
  /** «Hacer la evaluación» on the assessment card: the M06 start screen (M05-R17). */
  onStartAssessment: (topicId: string) => void;
  topicApi?: M3Api;
  /** Tests pass a fake voice and storage for read-aloud. */
  speaker?: Speaker;
  readAloudStore?: ReadAloudStore;
}

/**
 * The tutoring session screen (M05-R01..R03, M05-R23, FE-SES-01): topic bar, pillar row,
 * conversation and whiteboard, and the dock. Tablet and desktop (≥ 768 px): conversation left
 * (≈ 45 %) with the dock under it, whiteboard right. Phone: stacked, whiteboard collapsible.
 */
export function SessionScreen({
  sessionId,
  onPause,
  onBackToToday,
  onStartAssessment,
  topicApi,
  speaker,
  readAloudStore,
  ...options
}: SessionScreenProps) {
  const { t } = useTranslation();
  const state = useTutoringSession(sessionId, options);

  if (state.status === 'loading') {
    return (
      <Frame>
        <View className="flex-1 items-center justify-center gap-s3">
          <ActivityIndicator color={colors.progress} />
          <Text accessibilityLiveRegion="polite" className="font-sans text-body text-text-2">
            {t('session.loading')}
          </Text>
        </View>
      </Frame>
    );
  }
  if (state.status === 'error') {
    return (
      <Frame>
        <View className="flex-1 justify-center gap-s5 tablet:items-center">
          <View className="w-full gap-s3 tablet:w-[480px]">
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {t('session.loadError')}
            </Text>
            <Text className="font-sans text-body text-text-2">
              {state.error === 'offline' ? t('common.offline') : t('common.error')}
            </Text>
            <Button label={t('common.retry')} onPress={state.retry} />
            <Button label={t('session.backToToday')} variant="outline" onPress={onBackToToday} />
          </View>
        </View>
      </Frame>
    );
  }
  return (
    <SessionLayout
      view={state.view}
      runner={state.runner}
      dispatch={state.dispatch}
      onPause={onPause}
      actions={{
        onRest: onPause,
        onFinish: () => {
          // M05-R17: the summary ends the class. The server usually has already; if not, end it
          // without waiting: Hoy shows the session as done either way once it is.
          if (state.view.session.status === 'active') {
            void (options.api ?? appM5).endSession(state.view.session.id);
          }
          onBackToToday();
        },
        onStartAssessment,
      }}
      topicApi={topicApi}
      speaker={speaker}
      readAloudStore={readAloudStore}
    />
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 px-s4 tablet:px-s5">{children}</View>
    </SafeAreaView>
  );
}

interface LayoutProps {
  view: SessionView;
  runner: TurnRunner;
  dispatch: (action: SessionAction) => void;
  onPause: () => void;
  actions: CardActions;
  topicApi: M3Api | undefined;
  speaker: Speaker | undefined;
  readAloudStore: ReadAloudStore | undefined;
}

function SessionLayout({
  view,
  runner,
  dispatch,
  onPause,
  actions,
  topicApi,
  speaker,
  readAloudStore,
}: LayoutProps) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const wide = width >= breakpoints.tablet;
  const placement = useAvatarPlacement();
  const topic = useTopic(view.session.topicId, { auth: 'student', api: topicApi });
  const subjects = useStudentSubjects('student', view.session.studentId, { api: topicApi });
  const subject = subjects.data?.find((s) => s.id === topic.data?.subjectId) ?? null;
  // The student app has no grade of its own; the topic's grade is the student's (M05-R20).
  const grade = topic.data?.grade ?? null;

  const readAloud = useReadAloud({
    studentId: view.session.studentId,
    grade,
    // Only English: the detector knows Spanish and English (M05-R24).
    detectLanguage: subject?.code === 'english',
    messages: view.messages,
    speaker,
    store: readAloudStore,
  });

  const busy = isTurnInFlight(view);
  const send = (input: TurnInput) => {
    readAloud.stop();
    void runner.send(input);
  };

  const dock = (
    <View className="gap-s3">
      {readAloud.missingEnglishVoice ? (
        <Notice message={t('session.readAloud.noEnglishVoice')} />
      ) : null}
      <AnswerDock question={view.pendingQuestion} busy={busy} onSend={send} />
      <HelpBar
        busy={busy}
        onHelp={(action) => send({ kind: 'help', action })}
        onRepeat={readAloud.repeat}
        canRepeat={readAloud.canRepeat}
      />
    </View>
  );

  const board = (
    <BoardPanel
      blocks={view.board.blocks}
      avatar={selectAvatar(view)}
      open={view.board.open}
      wide={wide}
      onToggle={(open) => dispatch({ type: 'set_board_open', open })}
    />
  );
  const frankie = selectAvatar(view);
  const conversation = (
    <>
      {placement === 'chat' && frankie ? (
        <View className="flex-row items-center gap-s3">
          <TutorAvatar state={frankie} size={wide ? 64 : 48} />
          <Text
            importantForAccessibility="no"
            accessibilityElementsHidden
            className="font-sans text-caption text-text-2"
          >
            {t('tutor.avatar.caption', { state: t(`tutor.avatar.states.${frankie}`) })}
          </Text>
        </View>
      ) : null}
      <Conversation view={view} onRetry={() => void runner.retry()} actions={actions} />
    </>
  );

  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 gap-s3 px-s4 pb-s2 pt-s2 tablet:px-s5">
        <SessionTopBar
          title={topic.data?.title ?? null}
          subject={subject?.nameEs ?? null}
          wide={wide}
          onPause={onPause}
          readAloud={
            readAloud.enabled !== null && grade !== null && grade <= 6
              ? { on: readAloud.enabled, onToggle: readAloud.toggle }
              : null
          }
        />
        <PillarRow pillars={view.pillars} wide={wide} />
        {wide ? (
          <View testID="session-wide" className="flex-1 flex-row gap-s4">
            <View className="w-[45%] gap-s3">
              {conversation}
              {dock}
            </View>
            {board}
          </View>
        ) : (
          <View testID="session-stacked" className="flex-1 gap-s3">
            {board}
            {conversation}
            {dock}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
