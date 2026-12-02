import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform } from 'react-native';

import { renderWithProviders } from '@/test/render';

import { DateField } from './DateField';
import { formatLongDate, parseIsoDate, toIsoDate } from './date-value';

// The native picker has no JS implementation in Jest: a stand-in that exposes its props.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Picker = (props: { testID?: string }) => <View testID={props.testID} {...props} />;
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn() } };
});

const INITIAL = new Date(2018, 0, 1);

function Harness({ onChange }: { onChange: (v: string) => void }) {
  const [value, setValue] = useState<string | null>(null);
  return (
    <DateField
      label="Fecha de nacimiento"
      value={value}
      initialDate={INITIAL}
      maximumDate={new Date(2026, 11, 2)}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe('M01-R05 birth date (DateField)', () => {
  it('M01-R05 reads and writes YYYY-MM-DD in local time', () => {
    expect(toIsoDate(new Date(2016, 1, 29))).toBe('2016-02-29');
    expect(parseIsoDate('2016-02-29')?.getDate()).toBe(29);
    expect(parseIsoDate('2017-02-29')).toBeNull();
    expect(parseIsoDate('29/02/2016')).toBeNull();
    expect(formatLongDate('2016-02-29', 'es-CR')).toMatch(/29 de febrero de 2016/);
  });

  it('M01-R05 opens the iOS picker from the field and keeps the picked date', async () => {
    expect(Platform.OS).toBe('ios');
    const onChange = jest.fn();
    await renderWithProviders(<Harness onChange={onChange} />);
    const field = screen.getByRole('button', { name: 'Fecha de nacimiento: Elegir fecha' });
    expect(screen.queryByTestId('date-field-picker')).toBeNull();

    await fireEvent.press(field);
    expect(onChange).toHaveBeenLastCalledWith('2018-01-01');
    const picker = screen.getByTestId('date-field-picker');
    await fireEvent(picker, 'onChange', { type: 'set' }, new Date(2016, 5, 14));
    expect(onChange).toHaveBeenLastCalledWith('2016-06-14');

    await fireEvent.press(screen.getByRole('button', { name: 'Listo' }));
    expect(screen.queryByTestId('date-field-picker')).toBeNull();
    expect(
      screen.getByRole('button', { name: /^Fecha de nacimiento: 14 de junio de 2016/ }),
    ).toBeOnTheScreen();
  });
});
