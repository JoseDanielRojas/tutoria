import { Fit, Layout, useRive, useStateMachineInput } from '@rive-app/react-webgl2';
import { useEffect, useState } from 'react';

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
    <RiveComponent
      style={{
        width: size,
        height: size,
        opacity: ready ? 1 : 0,
        transition: still ? undefined : 'opacity 200ms ease-out',
      }}
      aria-hidden
    />
  );
}
