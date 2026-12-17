import type { AvatarState } from '@/features/session/session-reducer';

export interface RiveFrankieProps {
  state: AvatarState;
  /** Reduce Motion: one still pose. */
  still: boolean;
  talking: boolean;
  viseme: number;
  size: number;
  /** The file did not load: the caller shows the fallback (X01-R19). */
  onFailed: () => void;
}
