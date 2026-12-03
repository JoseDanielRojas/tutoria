import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { DevicePairing, DevicePairingStore } from './device-secret';
import type { StudentDeviceApi } from './student-device-api';
import { StudentPicker } from './StudentPicker';

const PAIRING: DevicePairing = { deviceId: 'device-1', deviceSecret: 's'.repeat(40) };
const SOFIA = { id: 'student-1', displayName: 'Sofía', avatar: 'avatar-05' as const };
const MATEO = { id: 'student-2', displayName: 'Mateo', avatar: null };

function fakeApi(overrides: Partial<StudentDeviceApi> = {}): jest.Mocked<StudentDeviceApi> {
  return {
    listStudents: jest.fn(async () => ({ ok: true as const, students: [SOFIA, MATEO] })),
    startSession: jest.fn(async () => ({ ok: false as const, error: 'unknown' as const })),
    ...overrides,
  } as jest.Mocked<StudentDeviceApi>;
}

function fakeStore(pairing: DevicePairing | null = PAIRING): jest.Mocked<DevicePairingStore> {
  return {
    save: jest.fn<Promise<void>, [DevicePairing]>(async () => undefined),
    load: jest.fn(async () => pairing),
    clear: jest.fn<Promise<void>, []>(async () => undefined),
  };
}

async function setup(api = fakeApi(), store = fakeStore()) {
  const onChoose = jest.fn();
  const onDeviceRevoked = jest.fn();
  const onGuardianMode = jest.fn();
  await renderWithProviders(
    <StudentPicker
      api={api}
      store={store}
      onChoose={onChoose}
      onDeviceRevoked={onDeviceRevoked}
      onGuardianMode={onGuardianMode}
    />,
  );
  return { api, store, onChoose, onDeviceRevoked, onGuardianMode };
}

describe('M01-R11 student profile picker', () => {
  it('M01-R11 shows each student by avatar and name', async () => {
    const { api } = await setup();
    expect(await screen.findByRole('header')).toHaveTextContent('¿Quién va a estudiar?');
    expect(await screen.findByRole('button', { name: 'Sofía' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Mateo' })).toBeOnTheScreen();
    expect(api.listStudents).toHaveBeenCalledWith(PAIRING);
  });

  it('M01-R11 choosing a student opens their PIN pad', async () => {
    const { onChoose } = await setup();
    await fireEvent.press(await screen.findByRole('button', { name: 'Sofía' }));
    expect(onChoose).toHaveBeenCalledWith(SOFIA);
  });

  it('M01-R11 the "Modo encargado" lock leads to the guardian exit', async () => {
    const { onGuardianMode } = await setup();
    await fireEvent.press(await screen.findByRole('button', { name: 'Modo encargado' }));
    expect(onGuardianMode).toHaveBeenCalledTimes(1);
  });

  it('M01-R17 a family without students shows a calm empty state', async () => {
    await setup(
      fakeApi({ listStudents: jest.fn(async () => ({ ok: true as const, students: [] })) }),
    );
    expect(
      await screen.findByText(
        'Todavía no hay estudiantes en esta familia. Pídele a tu encargado que agregue uno.',
      ),
    ).toBeOnTheScreen();
  });

  it('M01-R14 DEVICE_REVOKED clears the device secret and leaves the picker', async () => {
    const api = fakeApi({
      listStudents: jest.fn(async () => ({ ok: false as const, error: 'deviceRevoked' as const })),
    });
    const { store, onDeviceRevoked } = await setup(api);
    await waitFor(() => expect(onDeviceRevoked).toHaveBeenCalledTimes(1));
    expect(store.clear).toHaveBeenCalledTimes(1);
    expect(store.clear.mock.invocationCallOrder[0]).toBeLessThan(
      onDeviceRevoked.mock.invocationCallOrder[0]!,
    );
  });

  it('M01-R14 a device without a stored pairing is treated as unlinked', async () => {
    const { api, onDeviceRevoked } = await setup(fakeApi(), fakeStore(null));
    await waitFor(() => expect(onDeviceRevoked).toHaveBeenCalledTimes(1));
    expect(api.listStudents).not.toHaveBeenCalled();
  });

  it('M01-R17 an offline load offers a retry', async () => {
    const api = fakeApi();
    api.listStudents.mockResolvedValueOnce({ ok: false, error: 'offline' });
    await setup(api);
    expect(
      await screen.findByText('Parece que no hay internet. Intenta otra vez.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: 'Sofía' })).toBeOnTheScreen();
  });
});
