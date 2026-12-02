import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { useInterestOptions } from '@/components/students/interest-options';
import { MAX_STUDENT_INTERESTS, type InterestId } from '@/features/students/students-api';
import { renderWithProviders } from '@/test/render';

import { ChipMultiSelect } from './ChipMultiSelect';

function InterestChips({ onChange }: { onChange: (ids: InterestId[]) => void }) {
  const options = useInterestOptions();
  const [selected, setSelected] = useState<InterestId[]>([]);
  return (
    <ChipMultiSelect
      label="Lo que le gusta"
      options={options}
      selected={selected}
      onChange={(next) => {
        setSelected(next);
        onChange(next);
      }}
      max={MAX_STUDENT_INTERESTS}
      maxHint="Elija hasta 3"
    />
  );
}

const chip = (name: string) => screen.getByRole('checkbox', { name });

describe('M01-R05 interest chips (ChipMultiSelect)', () => {
  it('M01-R05 shows the 12 interests from INTEREST_IDS with their Spanish labels', async () => {
    await renderWithProviders(<InterestChips onChange={jest.fn()} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(12);
    expect(chip('Fútbol')).not.toBeChecked();
    expect(chip('Robots y tecnología')).toBeOnTheScreen();
    expect(chip('Superhéroes')).toBeOnTheScreen();
  });

  it('M01-AC13 allows 1 to 3 selections: at 3 the rest are disabled with a hint', async () => {
    const onChange = jest.fn();
    await renderWithProviders(<InterestChips onChange={onChange} />);
    await fireEvent.press(chip('Fútbol'));
    await fireEvent.press(chip('Animales'));
    expect(screen.queryByText('Elija hasta 3')).toBeNull();
    await fireEvent.press(chip('El espacio'));
    expect(onChange).toHaveBeenLastCalledWith(['soccer', 'animals', 'space']);
    expect(screen.getByText('Elija hasta 3')).toBeOnTheScreen();
    expect(chip('Música')).toBeDisabled();
    expect(chip('Fútbol')).toBeChecked();

    await fireEvent.press(chip('Música'));
    expect(onChange).toHaveBeenCalledTimes(3);

    // Unselecting one frees a slot again.
    await fireEvent.press(chip('Animales'));
    expect(onChange).toHaveBeenLastCalledWith(['soccer', 'space']);
    expect(chip('Música')).toBeEnabled();
    await fireEvent.press(chip('Música'));
    expect(onChange).toHaveBeenLastCalledWith(['soccer', 'space', 'music']);
  });
});
