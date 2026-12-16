import type { SafetyNoticeKind, UiAssessmentReady, UiSessionSummary } from '@tutoria/contracts';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import type { GradingResult as Grading } from '@/features/session/session-reducer';

/**
 * M05-R14: the result under the student's answer. «¡Correcto!» in mint, or a gentle «Casi» with
 * the tutor's feedback: no red and no cross at any level. Only `grading.result` brings it, after
 * the student answered, so it never shows the answer early.
 */
export function GradingResult({ grading }: { grading: Grading }) {
  const { t } = useTranslation();
  const title = gradingTitle(grading, t);
  // Screen readers hear it with the completed turn (`use-announce.ts`), not as a live region.
  return (
    <View
      accessible
      accessibilityLabel={describeGrading(grading, t)}
      className={`max-w-[85%] gap-s1 self-end rounded-card border px-s3 py-s2 ${
        grading.correct ? 'border-progress bg-surface-1' : 'border-line bg-surface-1'
      }`}
    >
      <Text
        className={`font-sans-bold text-body ${grading.correct ? 'text-progress' : 'text-text'}`}
      >
        {grading.correct ? `✓ ${title}` : title}
      </Text>
      {grading.feedback ? (
        <Text className="font-sans text-body text-text-2">{grading.feedback}</Text>
      ) : null}
    </View>
  );
}

function gradingTitle(grading: Grading, t: TFunction): string {
  return grading.correct ? t('session.grading.correct') : t('session.grading.almost');
}

/** The grading result in words, for screen readers (M05-R21). */
export function describeGrading(grading: Grading, t: TFunction): string {
  return [gradingTitle(grading, t), grading.feedback].filter(Boolean).join(' ');
}

/**
 * M05-R16: Frankie's protocol message (the tutor's text) with help for the kind, in a calm card:
 * not an alert and not an error color.
 */
export function SafetyNotice({ kind, children }: { kind: SafetyNoticeKind; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <View className="max-w-[92%] gap-s2 self-start rounded-card border border-focus bg-surface-1 px-s3 py-s3">
      <Text accessibilityRole="header" className="font-sans-bold text-body text-focus">
        {t('session.safety.title')}
      </Text>
      {children}
      <Text className="font-sans text-body text-text-2">
        {kind === 'wellbeing' ? t('session.safety.wellbeing') : t('session.safety.personalData')}
      </Text>
    </View>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-s3 rounded-card border border-line bg-surface-1 p-s4">
      <Text accessibilityRole="header" className="font-display text-body text-text">
        {title}
      </Text>
      {children}
    </View>
  );
}

/**
 * M05-R15, FE-SES-10: the break card. «Descansar» leaves like «Pausa»; «Seguir un poco más»
 * closes the card. Only the latest card has buttons.
 */
export function BreakCard({
  active,
  onRest,
  onKeepGoing,
}: {
  active: boolean;
  onRest: () => void;
  onKeepGoing: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Card title={t('session.break.title')}>
      <Text className="font-sans text-body text-text-2">{t('session.break.body')}</Text>
      {active ? (
        <View className="gap-s2 tablet:flex-row">
          <Button label={t('session.break.rest')} onPress={onRest} />
          <Button label={t('session.break.keepGoing')} variant="outline" onPress={onKeepGoing} />
        </View>
      ) : null}
    </Card>
  );
}

/**
 * M05-R17: the end of the class. Up to three ideas, the achievement in the reward color (used for
 * celebrations only), the next step, and «Volver a Hoy».
 */
export function SummaryCard({
  summary,
  active,
  onBackToToday,
}: {
  summary: UiSessionSummary;
  active: boolean;
  onBackToToday: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Card title={t('session.summary.title')}>
      <View className="gap-s2">
        {summary.ideas.map((idea, index) => (
          <View key={index} className="flex-row gap-s2">
            <Text importantForAccessibility="no" className="font-sans-bold text-body text-progress">
              {index + 1}.
            </Text>
            <Text className="flex-1 font-sans text-body text-text">{idea}</Text>
          </View>
        ))}
      </View>
      {summary.achievement ? (
        <View accessible className="gap-s1 rounded-control border border-reward px-s3 py-s2">
          <Text className="font-sans-bold text-caption text-reward">
            {t('session.summary.achievement')}
          </Text>
          <Text className="font-sans text-body text-text">{summary.achievement}</Text>
        </View>
      ) : null}
      <View accessible className="gap-s1">
        <Text className="font-sans-bold text-caption text-text-2">
          {t('session.summary.nextStep')}
        </Text>
        <Text className="font-sans text-body text-text">{summary.nextStep}</Text>
      </View>
      {active ? (
        <Button
          label={t('session.summary.backToToday')}
          variant="outline"
          onPress={onBackToToday}
        />
      ) : null}
    </Card>
  );
}

/** M05-R17: «Hacer la evaluación», with a calm note when pillars still need reinforcement. */
export function AssessmentCard({
  component,
  onStart,
}: {
  component: UiAssessmentReady;
  onStart: (topicId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Card title={t('session.assessment.title')}>
      {component.unprepared ? (
        <Text className="font-sans text-body text-text-2">
          {t('session.assessment.unprepared')}
        </Text>
      ) : null}
      <Button label={t('session.assessment.start')} onPress={() => onStart(component.topicId)} />
    </Card>
  );
}
