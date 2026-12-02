import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { renderWithProviders } from '@/test/render';

import { PinFields, pinProblem } from './PinFields';

function Harness({
  showErrors,
  initial = { pin: '', confirm: '' },
}: {
  showErrors: boolean;
  initial?: { pin: string; confirm: string };
}) {
  const [value, setValue] = useState(initial);
  return <PinFields {...value} onChange={setValue} showErrors={showErrors} />;
}

describe('M01-R05 student PIN fields', () => {
  it('M01-R05 accepts 4 to 6 digits typed twice and equal', () => {
    expect(pinProblem('1234', '1234')).toBeNull();
    expect(pinProblem('123456', '123456')).toBeNull();
    expect(pinProblem('123', '123')).toBe('format');
    expect(pinProblem('1234567', '1234567')).toBe('format');
    expect(pinProblem('12a4', '12a4')).toBe('format');
    expect(pinProblem('1234', '1243')).toBe('mismatch');
  });

  it('M01-R05 keeps digits only, masked, and stops at 6', async () => {
    await renderWithProviders(<Harness showErrors={false} />);
    const pin = screen.getByLabelText('PIN');
    await fireEvent.changeText(pin, '12-3a4567');
    expect(pin).toHaveDisplayValue('123456');
    expect(pin.props.secureTextEntry).toBe(true);
  });

  it('M01-R05 says nothing while the guardian is still typing', async () => {
    await renderWithProviders(<Harness showErrors={false} />);
    await fireEvent.changeText(screen.getByLabelText('PIN'), '1234');
    await fireEvent.changeText(screen.getByLabelText('Repita el PIN'), '1235');
    expect(screen.queryByText('Los dos PIN no coinciden.')).toBeNull();
  });

  it('M01-R05 after a save attempt it reports a mismatch on the second field', async () => {
    await renderWithProviders(<Harness showErrors initial={{ pin: '1234', confirm: '1235' }} />);
    expect(screen.getByText('Los dos PIN no coinciden.')).toBeOnTheScreen();
  });

  it('M01-R05 after a save attempt it reports a short PIN on the first field', async () => {
    await renderWithProviders(<Harness showErrors initial={{ pin: '12', confirm: '12' }} />);
    expect(screen.getByText('Use de 4 a 6 números.')).toBeOnTheScreen();
  });
});
