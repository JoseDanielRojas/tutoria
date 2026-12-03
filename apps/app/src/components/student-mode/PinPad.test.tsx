import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { renderWithProviders } from '@/test/render';

import { PinPad } from './PinPad';

function Harness({ onSubmit, busy = false }: { onSubmit: (pin: string) => void; busy?: boolean }) {
  const [value, setValue] = useState('');
  return (
    <PinPad
      value={value}
      onChange={setValue}
      onSubmit={() => onSubmit(value)}
      busy={busy}
      shakeKey={0}
    />
  );
}

async function setup(busy = false) {
  const onSubmit = jest.fn();
  await renderWithProviders(<Harness onSubmit={onSubmit} busy={busy} />);
  return { onSubmit };
}

const key = (name: string) => screen.getByRole('button', { name });

async function press(...names: string[]) {
  for (const name of names) await fireEvent.press(key(name));
}

describe('M01-R12 PIN pad', () => {
  it('M01-R12 has a 3x4 keypad with digits, delete and enter', async () => {
    await setup();
    for (const digit of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']) {
      expect(key(digit)).toBeOnTheScreen();
    }
    expect(key('Borrar')).toBeOnTheScreen();
    expect(key('Entrar')).toBeOnTheScreen();
  });

  it('M01-AC11 announces how many digits were typed, never the digits', async () => {
    await setup();
    await press('2', '5', '8');
    const dots = screen.getByLabelText('3 números escritos');
    expect(dots).toBeOnTheScreen();
    expect(screen.queryByText('258')).toBeNull();
    expect(screen.queryByLabelText(/258/)).toBeNull();
  });

  it('M01-R12 enables Entrar only from 4 digits and never submits on its own', async () => {
    const { onSubmit } = await setup();
    await press('2', '5', '8');
    expect(key('Entrar')).toBeDisabled();
    await press('0');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(key('Entrar')).toBeEnabled();
    await press('Entrar');
    expect(onSubmit).toHaveBeenCalledWith('2580');
  });

  it('M01-R12 takes at most 6 digits and deletes the last one', async () => {
    const { onSubmit } = await setup();
    await press('1', '2', '3', '4', '5', '6', '7');
    expect(screen.getByLabelText('6 números escritos')).toBeOnTheScreen();
    await press('Borrar');
    expect(screen.getByLabelText('5 números escritos')).toBeOnTheScreen();
    await press('Entrar');
    expect(onSubmit).toHaveBeenCalledWith('12345');
  });

  it('M01-R12 keeps every digit of fast taps that land before a re-render', async () => {
    const onChange = jest.fn();
    await renderWithProviders(
      <PinPad value="" onChange={onChange} onSubmit={jest.fn()} busy={false} shakeKey={0} />,
    );
    await press('2', '5', '8');
    expect(onChange.mock.calls.map(([value]) => value)).toEqual(['2', '25', '258']);
  });

  it('M01-R12 locks the keys while the PIN is being checked', async () => {
    await setup(true);
    expect(key('1')).toBeDisabled();
    expect(key('Borrar')).toBeDisabled();
  });
});
