import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Text, View } from 'react-native';

import { useLipSync } from '@/features/session/lip-sync';
import type { AvatarState } from '@/features/session/session-reducer';
import { useReduceMotion } from '@/lib/use-reduce-motion';

import { RiveFrankie, riveFrankieAvailable } from './RiveFrankie';

/**
 * The two tutor styles (X01-R10). The contract has no `tutorStyle` yet (backend task B1 of X01),
 * so the session passes the default, «Frankie Amigable».
 */
export type TutorStyle = 'friendly' | 'dynamic';

export interface TutorAvatarProps {
  state: AvatarState;
  tutorStyle?: TutorStyle;
  /** Side of the square, in px. */
  size?: number;
}

/**
 * Frankie (X01-R11): the chosen style in eight states, driven by the session events only
 * (M05-R09). PLACEHOLDER ART (X01 design, «Assets»): simple shapes until the final stills arrive;
 * the face, the accessory and the motion change per state. With Reduce Motion it is a still pose.
 */
export function TutorAvatar({ state, tutorStyle = 'friendly', size = 72 }: TutorAvatarProps) {
  const { t } = useTranslation();
  const reduceMotion = useReduceMotion();
  const motion = useStateMotion(state, reduceMotion);
  const pose = POSES[state];
  const unit = size / 72;
  const ring = tutorStyle === 'friendly' ? 'border-progress' : 'border-primary';
  // SPIKE (X01-R17..R19, spec PR #74): the Rive Frankie on web, the placeholder elsewhere.
  const [riveFailed, setRiveFailed] = useState(false);
  const useRiveArt = riveFrankieAvailable && tutorStyle === 'friendly' && !riveFailed;
  const mouth = useLipSync(useRiveArt && !reduceMotion);

  if (useRiveArt) {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('tutor.avatar.label', { state: t(`tutor.avatar.states.${state}`) })}
        testID="tutor-avatar"
        style={{ width: size, height: size }}
      >
        <RiveFrankie
          state={state}
          still={reduceMotion}
          talking={mouth.talking}
          viseme={mouth.viseme}
          size={size}
          onFailed={() => setRiveFailed(true)}
        />
      </View>
    );
  }

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('tutor.avatar.label', { state: t(`tutor.avatar.states.${state}`) })}
      testID="tutor-avatar"
      style={{ width: size, height: size }}
    >
      <Animated.View style={{ flex: 1, transform: motion }}>
        <View
          className={`flex-1 items-center justify-center rounded-[22px] border-[3px] bg-surface-2 ${ring}`}
        >
          <View style={{ flexDirection: 'row', gap: 14 * unit, marginBottom: 8 * unit }}>
            <Eye shape={pose.eyes} unit={unit} />
            <Eye shape={pose.eyes} unit={unit} />
          </View>
          <Mouth shape={pose.mouth} unit={unit} />
        </View>
      </Animated.View>
      {pose.accessory ? (
        <Text
          importantForAccessibility="no"
          accessibilityElementsHidden
          style={{ position: 'absolute', top: -6 * unit, right: -8 * unit, fontSize: 22 * unit }}
        >
          {pose.accessory}
        </Text>
      ) : null}
    </View>
  );
}

type EyeShape = 'open' | 'closed' | 'happy' | 'up';
type MouthShape = 'smile' | 'big' | 'open' | 'flat' | 'small';

/** Each state's face and decorative accessory. */
const POSES: Record<AvatarState, { eyes: EyeShape; mouth: MouthShape; accessory: string | null }> =
  {
    greeting: { eyes: 'happy', mouth: 'big', accessory: '👋' },
    listening: { eyes: 'open', mouth: 'small', accessory: null },
    explaining: { eyes: 'open', mouth: 'open', accessory: '✏️' },
    thinking: { eyes: 'up', mouth: 'flat', accessory: '💭' },
    hint: { eyes: 'open', mouth: 'smile', accessory: '💡' },
    celebrating: { eyes: 'happy', mouth: 'big', accessory: '✨' },
    resting: { eyes: 'closed', mouth: 'small', accessory: '💤' },
    error: { eyes: 'open', mouth: 'flat', accessory: '🔧' },
  };

function Eye({ shape, unit }: { shape: EyeShape; unit: number }) {
  const w = 10 * unit;
  if (shape === 'closed') {
    return <View className="bg-text" style={{ width: w + 2, height: 3 * unit, borderRadius: 2 }} />;
  }
  if (shape === 'happy') {
    // An upside-down U: only the top of a ring.
    return (
      <View
        className="border-text"
        style={{
          width: w + 2,
          height: (w + 2) / 2,
          borderTopLeftRadius: w,
          borderTopRightRadius: w,
          borderWidth: 3 * unit,
          borderBottomWidth: 0,
        }}
      />
    );
  }
  return (
    <View
      className="bg-text"
      style={{
        width: w,
        height: w * 1.2,
        borderRadius: w,
        transform: shape === 'up' ? [{ translateY: -3 * unit }] : [],
      }}
    />
  );
}

function Mouth({ shape, unit }: { shape: MouthShape; unit: number }) {
  if (shape === 'flat') {
    return (
      <View className="bg-text" style={{ width: 16 * unit, height: 3 * unit, borderRadius: 2 }} />
    );
  }
  if (shape === 'open') {
    return (
      <View
        className="bg-text"
        style={{ width: 14 * unit, height: 10 * unit, borderRadius: 7 * unit }}
      />
    );
  }
  const width = shape === 'big' ? 26 * unit : shape === 'smile' ? 20 * unit : 14 * unit;
  // A U: only the bottom of a ring.
  return (
    <View
      className="border-text"
      style={{
        width,
        height: width / 2,
        borderBottomLeftRadius: width,
        borderBottomRightRadius: width,
        borderWidth: 3 * unit,
        borderTopWidth: 0,
      }}
    />
  );
}

/**
 * The state's motion: a soft bob while explaining or greeting, a slow sway while thinking, a hop
 * when celebrating; still otherwise and always still with Reduce Motion (DESIGN.md).
 */
function useStateMotion(state: AvatarState, reduceMotion: boolean) {
  const [value] = useState(() => new Animated.Value(0));

  useEffect(() => {
    value.setValue(0);
    const kind = MOTION[state];
    if (reduceMotion || !kind) return;
    const duration = kind === 'hop' ? 360 : kind === 'sway' ? 1400 : 900;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 0,
          duration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
      kind === 'hop' ? { iterations: 3 } : undefined,
    );
    animation.start();
    return () => animation.stop();
  }, [state, reduceMotion, value]);

  const kind = reduceMotion ? null : MOTION[state];
  if (kind === 'sway') {
    return [{ rotate: value.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '4deg'] }) }];
  }
  if (kind === 'hop') {
    return [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }];
  }
  if (kind === 'bob') {
    return [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }];
  }
  return [];
}

const MOTION: Record<AvatarState, 'bob' | 'sway' | 'hop' | null> = {
  greeting: 'bob',
  listening: null,
  explaining: 'bob',
  thinking: 'sway',
  hint: null,
  celebrating: 'hop',
  resting: null,
  error: null,
};
