import type { PillarStatus, PillarStep, SessionPillar } from '@tutoria/contracts';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Animated, Text, View } from 'react-native';

import { useReduceMotion } from '@/lib/use-reduce-motion';
import { duration } from '@/theme/motion';
import { colors } from '@/theme/tokens';

/** Decorative: the understood mark (the word is in the label). */
const CHECK = '✓';

/** The engine's steps in order (BE-ENG-10..14), for the step track of the open tile. */
const STEPS: readonly PillarStep[] = [
  'diagnose',
  'explain',
  'verify',
  'reexplain',
  'guided_practice',
  'independent_practice',
  'done',
];

/** How far the open pillar is, 0-100, from its step. */
export function stepPercent(step: PillarStep): number {
  return Math.round((STEPS.indexOf(step) / (STEPS.length - 1)) * 100);
}

/** The pillar being worked on: the one in progress, else none. */
function isOpen(pillar: SessionPillar): boolean {
  return pillar.status === 'in_progress';
}

/** Border, fill and number color per status; understood and reinforce also show a word. */
const TONE: Record<PillarStatus, { box: string; number: string }> = {
  pending: { box: 'border-line', number: 'text-text-3' },
  in_progress: { box: 'border-progress bg-surface-2', number: 'text-progress' },
  understood: { box: 'border-surface-1 bg-surface-1', number: 'text-progress' },
  needs_reinforcement: { box: 'border-reinforce bg-surface-1', number: 'text-reinforce' },
  skipped: { box: 'border-line border-dashed', number: 'text-text-3' },
};

export interface PillarRowProps {
  pillars: SessionPillar[];
  /** Tablet and desktop: a tile per pillar. Phone: numbered stubs and the open tile. */
  wide: boolean;
}

/**
 * The pillar row (M05-R03, FE-SES-01): each pillar with its number, title and status, never by
 * color alone; the open one shows its step text and step track. Changes animate in 150-250 ms,
 * and not at all with Reduce Motion.
 */
export function PillarRow({ pillars, wide }: PillarRowProps) {
  const ordered = [...pillars].sort((a, b) => a.position - b.position);
  return (
    <View className="flex-row gap-s2" accessibilityRole="list">
      {ordered.map((pillar, i) =>
        isOpen(pillar) ? (
          <OpenTile key={pillar.objectiveId} pillar={pillar} number={i + 1} wide={wide} />
        ) : wide ? (
          <Tile key={pillar.objectiveId} pillar={pillar} number={i + 1} />
        ) : (
          <Stub key={pillar.objectiveId} pillar={pillar} number={i + 1} />
        ),
      )}
    </View>
  );
}

interface ItemProps {
  pillar: SessionPillar;
  number: number;
}

function StatusMark({ status }: { status: PillarStatus }) {
  if (status !== 'understood') return null;
  return (
    <View className="absolute -right-s1 -top-s1 h-[16px] w-[16px] items-center justify-center rounded-full bg-progress">
      <Text className="font-sans text-[10px] font-bold text-on-progress">{CHECK}</Text>
    </View>
  );
}

/** Phone: a numbered stub; the word is in its label for screen readers. */
function Stub({ pillar, number }: ItemProps) {
  const { t } = useTranslation();
  const tone = TONE[pillar.status];
  return (
    <View
      accessible
      accessibilityLabel={t('session.pillar.a11y', {
        number,
        title: pillar.title,
        status: t(`session.pillar.status.${pillar.status}`),
      })}
      className={`h-[48px] w-[40px] items-center justify-center rounded-control border-2 ${tone.box}`}
    >
      <Text className={`font-display text-lead ${tone.number}`}>{number}</Text>
      <StatusMark status={pillar.status} />
    </View>
  );
}

/** Tablet: a tile with the number and, for understood or to reinforce, the word. */
function Tile({ pillar, number }: ItemProps) {
  const { t } = useTranslation();
  const tone = TONE[pillar.status];
  const word =
    pillar.status === 'understood' || pillar.status === 'needs_reinforcement'
      ? t(`session.pillar.status.${pillar.status}`)
      : null;
  return (
    <View
      accessible
      accessibilityLabel={t('session.pillar.a11y', {
        number,
        title: pillar.title,
        status: t(`session.pillar.status.${pillar.status}`),
      })}
      className={`min-h-[64px] min-w-[64px] justify-between rounded-card border-2 p-s2 ${tone.box}`}
    >
      <Text className={`font-display text-title ${tone.number}`}>{number}</Text>
      {word ? <Text className={`font-sans text-caption ${tone.number}`}>{word}</Text> : null}
      <StatusMark status={pillar.status} />
    </View>
  );
}

/**
 * The open pillar: number, title, step text and step track. It fades in when a pillar opens and
 * its track moves to the new step in `duration.base`; with Reduce Motion both are instant.
 */
function OpenTile({ pillar, number, wide }: ItemProps & { wide: boolean }) {
  const { t } = useTranslation();
  const reduce = useReduceMotion();
  const step = t(`session.pillar.step.${pillar.step}`);
  const percent = stepPercent(pillar.step);
  const [track] = useState(() => new Animated.Value(percent));
  const [shown] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(shown, {
      toValue: 1,
      duration: reduce ? 0 : duration.base,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [shown, reduce]);

  useEffect(() => {
    const animation = Animated.timing(track, {
      toValue: percent,
      duration: reduce ? 0 : duration.base,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [track, percent, reduce]);

  // Classes go on plain Views; the Animated.Views carry only the animated style.
  return (
    <Animated.View style={[wide ? { width: 280 } : { flex: 1 }, { opacity: shown }]}>
      <View
        accessible
        accessibilityLabel={t('session.pillar.a11yStep', { number, title: pillar.title, step })}
        className="min-h-[48px] justify-center gap-s1 rounded-control border-2 border-progress bg-surface-2 px-s3 py-s1"
      >
        <Text numberOfLines={1} className="font-sans text-secondary font-bold text-text">
          {number} · {pillar.title}
        </Text>
        <Text numberOfLines={1} className="font-sans text-caption text-text-2">
          {step}
        </Text>
        <View className="h-[4px] overflow-hidden rounded-full bg-surface-3">
          <Animated.View
            style={{
              height: '100%',
              borderRadius: 999,
              backgroundColor: colors.progress,
              width: track.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
            }}
          />
        </View>
      </View>
    </Animated.View>
  );
}
