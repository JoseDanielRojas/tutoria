import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import { AvatarGrid } from './AvatarGrid';

describe('M01-R05 AvatarGrid', () => {
  it('M01-R05 offers the 12 avatars of the illustrated set, none chosen at first', async () => {
    await renderWithProviders(
      <AvatarGrid label="Su avatar" selected={null} onSelect={jest.fn()} />,
    );
    const avatars = screen.getAllByRole('radio');
    expect(avatars).toHaveLength(12);
    for (const avatar of avatars) expect(avatar).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Avatar 12' })).toBeOnTheScreen();
  });

  it('M01-R05 marks the chosen avatar and reports its id', async () => {
    const onSelect = jest.fn();
    await renderWithProviders(
      <AvatarGrid label="Su avatar" selected="avatar-03" onSelect={onSelect} />,
    );
    expect(screen.getByRole('radio', { name: 'Avatar 3' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Avatar 7' }));
    expect(onSelect).toHaveBeenCalledWith('avatar-07');
  });
});
