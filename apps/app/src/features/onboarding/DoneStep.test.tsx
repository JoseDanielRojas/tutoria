import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import { DoneStep } from './DoneStep';

const student = { id: 'student-1', displayName: 'Sofía', avatar: 'avatar-05' as const };

async function setup() {
  const onStartStudentMode = jest.fn();
  const onGoHome = jest.fn();
  await renderWithProviders(
    <DoneStep student={student} onStartStudentMode={onStartStudentMode} onGoHome={onGoHome} />,
  );
  return { onStartStudentMode, onGoHome };
}

describe('M01-R06 onboarding done screen', () => {
  it('M01-R06 names the new student and shows their avatar', async () => {
    await setup();
    expect(screen.getByRole('header')).toHaveTextContent(
      'Todo listo para la primera clase de Sofía',
    );
    expect(screen.getByRole('image', { name: 'Avatar 5 de Sofía' })).toBeOnTheScreen();
  });

  it('M01-R06 offers student mode on this phone as the one primary action', async () => {
    const { onStartStudentMode, onGoHome } = await setup();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Empezar la primera clase en este teléfono' }),
    );
    expect(onStartStudentMode).toHaveBeenCalledTimes(1);
    expect(onGoHome).not.toHaveBeenCalled();
  });

  it('M01-R06 lets the guardian go to the home instead', async () => {
    const { onStartStudentMode, onGoHome } = await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Ir al inicio' }));
    expect(onGoHome).toHaveBeenCalledTimes(1);
    expect(onStartStudentMode).not.toHaveBeenCalled();
  });
});
