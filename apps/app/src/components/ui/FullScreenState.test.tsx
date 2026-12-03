import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import { FullScreenState } from './FullScreenState';

describe('M01-R14 M01-R16 FullScreenState', () => {
  it('M01-R17 shows a header, a short explanation and exactly one action', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <FullScreenState title="Título" body="Explicación" action={{ label: 'Seguir', onPress }} />,
    );

    expect(screen.getByRole('header', { name: 'Título' })).toBeOnTheScreen();
    expect(screen.getByText('Explicación')).toBeOnTheScreen();
    expect(screen.getAllByRole('button')).toHaveLength(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Seguir' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
