import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { DevicePairing, DevicePairingStore } from './device-secret';
import { StudentModeReturn } from './StudentModeReturn';

function fakePairing(pairing: DevicePairing | null): jest.Mocked<DevicePairingStore> {
  return {
    save: jest.fn<Promise<void>, [DevicePairing]>(async () => undefined),
    load: jest.fn(async () => pairing),
    clear: jest.fn<Promise<void>, []>(async () => undefined),
  };
}

describe('M01-R13 back to student mode from the guardian home', () => {
  it('M01-R13 on a paired device it locks guardian mode again without pairing', async () => {
    const lock = jest.fn();
    const onLocked = jest.fn();
    const store = fakePairing({ deviceId: 'device-1', deviceSecret: 's'.repeat(40) });
    await renderWithProviders(
      <StudentModeReturn pairingStore={store} lock={lock} onLocked={onLocked} />,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Volver al modo estudiante' }));
    expect(lock).toHaveBeenCalledTimes(1);
    expect(onLocked).toHaveBeenCalledTimes(1);
    expect(store.save).not.toHaveBeenCalled();
    expect(store.clear).not.toHaveBeenCalled();
  });

  it('M01-R13 shows nothing on a device that is not paired', async () => {
    const store = fakePairing(null);
    await renderWithProviders(<StudentModeReturn pairingStore={store} onLocked={jest.fn()} />);
    await waitFor(() => expect(store.load).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Volver al modo estudiante' })).toBeNull();
  });
});
