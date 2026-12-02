import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { DraftStore, FamilyDraft } from './family-draft';
import { FamilyStep } from './FamilyStep';

function fakeStore(initial: FamilyDraft | null = null): jest.Mocked<DraftStore> & {
  saved: () => FamilyDraft | undefined;
} {
  let current = initial;
  const store = {
    load: jest.fn(async () => current),
    save: jest.fn(async (draft: FamilyDraft) => {
      current = draft;
    }),
    clear: jest.fn(async () => {
      current = null;
    }),
  };
  return { ...store, saved: () => current ?? undefined };
}

async function setup(store = fakeStore()) {
  const onContinue = jest.fn();
  await renderWithProviders(<FamilyStep onContinue={onContinue} draftStore={store} />);
  await waitFor(() => expect(store.load).toHaveBeenCalled());
  return { onContinue, store };
}

const nameField = () => screen.getByLabelText('Nombre de la familia');
const continueButton = () => screen.getByRole('button', { name: 'Continuar' });

describe('M01-R02 onboarding family step', () => {
  it('M01-R02 shows step 2 of 4 with Costa Rica as the default time zone', async () => {
    await setup();
    expect(screen.getByRole('header')).toHaveTextContent('Su familia');
    expect(screen.getByRole('progressbar')).toHaveAccessibleName('Paso 2 de 4: Familia');
    expect(screen.getByText('Costa Rica')).toBeOnTheScreen();
  });

  it('M01-R02 asks for the family name before continuing', async () => {
    const { onContinue } = await setup();
    await fireEvent.changeText(nameField(), '   ');
    await fireEvent.press(continueButton());
    expect(await screen.findByText('Escriba el nombre de su familia.')).toBeOnTheScreen();
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('M01-R02 saves the trimmed draft and continues', async () => {
    const { onContinue, store } = await setup();
    await fireEvent.changeText(nameField(), '  Familia Rojas ');
    await fireEvent.press(continueButton());
    await waitFor(() => expect(onContinue).toHaveBeenCalledTimes(1));
    expect(store.saved()).toEqual({ familyName: 'Familia Rojas', timezone: 'America/Costa_Rica' });
  });

  it('M01-R02 lets the guardian change the time zone', async () => {
    const { onContinue, store } = await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Cambiar' }));
    expect(screen.getByRole('radio', { name: 'Costa Rica' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Panamá' }));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText('Panamá')).toBeOnTheScreen();
    await fireEvent.changeText(nameField(), 'Familia Rojas');
    await fireEvent.press(continueButton());
    await waitFor(() => expect(onContinue).toHaveBeenCalled());
    expect(store.saved()?.timezone).toBe('America/Panama');
  });

  it('M01-R03 restores the draft after a restart', async () => {
    await setup(fakeStore({ familyName: 'Familia Mora', timezone: 'America/Managua' }));
    await waitFor(() => expect(nameField()).toHaveDisplayValue('Familia Mora'));
    expect(screen.getByText('Nicaragua')).toBeOnTheScreen();
  });

  it('M01-R02 has no back action: the account step cannot be redone', async () => {
    await setup();
    expect(screen.queryByRole('button', { name: 'Atrás' })).toBeNull();
  });
});
