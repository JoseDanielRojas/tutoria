import { createContext, useContext } from 'react';

/**
 * SPIKE (spec PR #74, open question 11): where Frankie stands in the session, to compare.
 * - `chat`: the X01 design text, in the conversation zone header (64 px wide, 48 px phone).
 * - `board`: what feat/X01-R11-tutor-avatar built, in the whiteboard header (72 / 48 px).
 * - `teacher`: the trial, standing beside the whiteboard (200 px wide, 120 px phone).
 */
export type AvatarPlacement = 'chat' | 'board' | 'teacher';

export const AvatarPlacementContext = createContext<AvatarPlacement>('teacher');

export const useAvatarPlacement = () => useContext(AvatarPlacementContext);

export const isAvatarPlacement = (value: unknown): value is AvatarPlacement =>
  value === 'chat' || value === 'board' || value === 'teacher';
