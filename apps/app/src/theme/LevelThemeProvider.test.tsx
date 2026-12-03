import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { LevelThemeProvider, useLevelTheme } from './LevelThemeProvider';

function Probe() {
  const theme = useLevelTheme();
  return <Text testID="probe">{`${theme.level}:${theme.ramp.body[0]}:${theme.illustration}`}</Text>;
}

describe('X01-R04 LevelThemeProvider', () => {
  it('X01-R04 defaults to the primary level outside a provider', async () => {
    await render(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent('primary:17:rich');
  });

  it('X01-AC10 a level change from primary to secondary uses the smaller ramp', async () => {
    const view = await render(
      <LevelThemeProvider level="primary">
        <Probe />
      </LevelThemeProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('primary:17:rich');
    await view.rerender(
      <LevelThemeProvider level="secondary">
        <Probe />
      </LevelThemeProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('secondary:16:reduced');
  });

  it('X01-R04 the nearest provider wins (a student area inside a guardian shell)', async () => {
    await render(
      <LevelThemeProvider level="secondary">
        <LevelThemeProvider level="advanced">
          <Probe />
        </LevelThemeProvider>
      </LevelThemeProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('advanced:16:reduced');
  });
});
