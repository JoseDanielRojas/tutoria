import { Fit, Layout, useRive, useStateMachineInput } from '@rive-app/react-webgl2';
import { useEffect, useRef, useState } from 'react';

import type { AvatarState } from '@/features/session/session-reducer';

import type { RiveFrankieProps } from './RiveFrankie.types';

/**
 * SPIKE (X01-R17, spec PR #74, not approved yet): Frankie Amigable from the Rive file, on web only.
 * The app sets the `Tutor` state machine inputs and nothing else.
 */
export const riveFrankieAvailable = true;

const STATE_NUMBER: Record<AvatarState, number> = {
  greeting: 0,
  listening: 1,
  explaining: 2,
  thinking: 3,
  hint: 4,
  celebrating: 5,
  resting: 6,
  error: 7,
};

const MACHINE = 'Tutor';

// SPIKE: `?frankie=dynamic` loads Frankie Dinámico (same artboard, inputs and state machine).
function riveSource(): string {
  const dynamic =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('frankie') === 'dynamic';
  return dynamic ? '/tutor/frankie_dynamic.riv' : '/tutor/frankie_friendly.riv';
}

export function RiveFrankie({ state, still, talking, viseme, size, onFailed }: RiveFrankieProps) {
  // The WebGL canvas is black until the file draws its first frame: keep it invisible until then.
  const [ready, setReady] = useState(false);
  const { rive, RiveComponent } = useRive({
    onLoad: () => setReady(true),
    src: riveSource(),
    artboard: 'Frankie',
    stateMachines: MACHINE,
    autoplay: true,
    layout: new Layout({ fit: Fit.Contain }),
    onLoadError: () => onFailed(),
  });

  const stateInput = useStateMachineInput(rive, MACHINE, 'state');
  const stillInput = useStateMachineInput(rive, MACHINE, 'still');
  const talkingInput = useStateMachineInput(rive, MACHINE, 'talking');
  const visemeInput = useStateMachineInput(rive, MACHINE, 'viseme');

  useEffect(() => {
    if (stateInput) stateInput.value = STATE_NUMBER[state];
  }, [stateInput, state]);

  // SPIKE: a short hop (squash, then stretch) hides the instant pose swap. Skipped on the first
  // state, in still mode and when the student asked the system for reduced motion.
  const hopTarget = useRef<HTMLDivElement | null>(null);
  const previousState = useRef(state);
  useEffect(() => {
    if (previousState.current === state) return;
    previousState.current = state;
    const element = hopTarget.current;
    if (!element || still || !ready) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate(
      [
        { transform: 'scale(1, 1)' },
        { transform: 'scale(1.04, 0.95)', offset: 0.35 },
        { transform: 'translateY(-2%) scale(0.98, 1.03)', offset: 0.7 },
        { transform: 'scale(1, 1)' },
      ],
      { duration: 240, easing: 'ease-out' },
    );
  }, [state, still, ready]);
  useEffect(() => {
    if (stillInput) stillInput.value = still;
  }, [stillInput, still]);
  useEffect(() => {
    if (talkingInput) talkingInput.value = talking && !still;
  }, [talkingInput, talking, still]);
  useEffect(() => {
    if (visemeInput) visemeInput.value = still ? 0 : viseme;
  }, [visemeInput, viseme, still]);

  return (
    <div ref={hopTarget} style={{ width: size, height: size, transformOrigin: '50% 100%' }}>
      <RiveComponent
        style={{
          width: size,
          height: size,
          opacity: ready ? 1 : 0,
          transition: still ? undefined : 'opacity 200ms ease-out',
        }}
        aria-hidden
      />
    </div>
  );
}
