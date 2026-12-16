import { screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import type { AvatarState } from '@/features/session/session-reducer';
import { renderWithProviders } from '@/test/render';

import { TutorAvatar } from './TutorAvatar';

afterEach(() => jest.restoreAllMocks());

describe('X01-R11 TutorAvatar', () => {
  it.each<[AvatarState, string]>([
    ['greeting', 'Frankie: te saluda'],
    ['listening', 'Frankie: te escucha'],
    ['explaining', 'Frankie: está explicando'],
    ['thinking', 'Frankie: está pensando'],
    ['hint', 'Frankie: te da una pista'],
    ['celebrating', 'Frankie: celebra contigo'],
    ['resting', 'Frankie: descansa'],
    ['error', 'Frankie: tuvo un problema, intentemos otra vez'],
  ])('%s: an image named by its state', async (state, label) => {
    await renderWithProviders(<TutorAvatar state={state} />);
    expect(screen.getByRole('image', { name: label })).toBeTruthy();
  });

  it('draws each style with its own ring', async () => {
    const { rerender } = await renderWithProviders(<TutorAvatar state="listening" />);
    const friendly = JSON.stringify(screen.toJSON());
    await rerender(<TutorAvatar state="listening" tutorStyle="dynamic" />);
    expect(JSON.stringify(screen.toJSON())).not.toBe(friendly);
  });

  it('with Reduce Motion it is a still pose', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await renderWithProviders(<TutorAvatar state="celebrating" />);
    // Wait for the setting to be read, then check the moving layer has no transform.
    await screen.findByRole('image', { name: 'Frankie: celebra contigo' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const layer = screen.getByTestId('tutor-avatar').children[0];
    const style =
      typeof layer === 'object' && layer !== null && 'props' in layer
        ? StyleSheet.flatten((layer as { props: { style?: object } }).props.style)
        : {};
    expect(style).toMatchObject({ transform: [] });
  });
});
