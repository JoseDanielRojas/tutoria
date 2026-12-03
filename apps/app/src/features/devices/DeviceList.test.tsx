import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { Device, DevicesApi } from './devices-api';
import { DeviceList } from './DeviceList';

const TZ = 'America/Costa_Rica';
const day = (iso: string) =>
  new Intl.DateTimeFormat('es-CR', { dateStyle: 'medium', timeZone: TZ }).format(new Date(iso));

const tablet: Device = {
  id: 'd1',
  name: 'Tableta de la casa',
  platform: 'android',
  createdAt: '2026-10-01T15:00:00Z',
  lastSeenAt: '2026-11-30T23:30:00Z',
  revokedAt: null,
};
const phone: Device = {
  id: 'd2',
  name: 'iPhone de Ana',
  platform: 'ios',
  createdAt: '2026-11-02T15:00:00Z',
  lastSeenAt: null,
  revokedAt: null,
};
const oldPhone: Device = {
  id: 'd3',
  name: 'Teléfono viejo',
  platform: 'android',
  createdAt: '2026-01-10T15:00:00Z',
  lastSeenAt: '2026-05-01T15:00:00Z',
  revokedAt: '2026-06-01T15:00:00Z',
};

function fakeApi(devices: Device[], overrides: Partial<DevicesApi> = {}): jest.Mocked<DevicesApi> {
  return {
    list: jest.fn(async () => ({ ok: true as const, devices })),
    revoke: jest.fn(async () => ({ ok: true as const })),
    ...overrides,
  } as jest.Mocked<DevicesApi>;
}

const render = (api: DevicesApi, confirm = jest.fn(async () => true)) =>
  renderWithProviders(<DeviceList api={api} confirm={confirm} timeZone={TZ} />);

describe('M01-R15 Ajustes devices', () => {
  it('M01-R15 lists each device with its name, platform, paired date and last seen', async () => {
    await render(fakeApi([tablet, phone, oldPhone]));

    const row = await screen.findByTestId('device-d1');
    expect(within(row).getByText('Tableta de la casa')).toBeOnTheScreen();
    expect(within(row).getByText('Android')).toBeOnTheScreen();
    expect(within(row).getByText(`Vinculado el ${day(tablet.createdAt)}`)).toBeOnTheScreen();
    // 23:30 UTC on Nov 30 is still Nov 30 in Costa Rica: dates use the family time zone.
    expect(within(row).getByText(`Última vez: ${day(tablet.lastSeenAt!)}`)).toBeOnTheScreen();

    const neverUsed = screen.getByTestId('device-d2');
    expect(within(neverUsed).getByText('iPhone o iPad')).toBeOnTheScreen();
    expect(within(neverUsed).getByText('Última vez: todavía no se ha usado')).toBeOnTheScreen();

    const revoked = screen.getByTestId('device-d3');
    expect(
      within(revoked).getByText(`Desvinculado el ${day(oldPhone.revokedAt!)}`),
    ).toBeOnTheScreen();
    expect(within(revoked).queryByRole('button')).toBeNull();
  });

  it('M01-R15 revokes a device only after the guardian confirms the consequence', async () => {
    const api = fakeApi([tablet]);
    const confirm = jest.fn(async () => true);
    await render(api, confirm);

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Desvincular Tableta de la casa' }),
    );

    await waitFor(() => expect(api.revoke).toHaveBeenCalledWith('d1'));
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '¿Desvincular «Tableta de la casa»?',
        confirmLabel: 'Desvincular',
        cancelLabel: 'Cancelar',
      }),
    );
    expect(await screen.findByText(/^Desvinculado el /, {}, { timeout: 2000 })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Desvincular Tableta de la casa' })).toBeNull();
  });

  it('M01-R15 does nothing when the guardian cancels', async () => {
    const api = fakeApi([tablet]);
    await render(
      api,
      jest.fn(async () => false),
    );

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Desvincular Tableta de la casa' }),
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Desvincular Tableta de la casa' })).toBeEnabled(),
    );
    expect(api.revoke).not.toHaveBeenCalled();
  });

  it('M01-R17 keeps the device and explains when revoking fails', async () => {
    const api = fakeApi([tablet], {
      revoke: jest.fn(async () => ({ ok: false as const, error: 'offline' as const })),
    });
    await render(api);

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Desvincular Tableta de la casa' }),
    );

    expect(
      await screen.findByText('Sin conexión. Revise su internet y vuelva a intentarlo.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Desvincular Tableta de la casa' }),
    ).toBeOnTheScreen();
  });

  it('M01-R17 shows an empty state when no device has student mode', async () => {
    await render(fakeApi([]));
    expect(
      await screen.findByText('Ningún dispositivo tiene el modo estudiante todavía.'),
    ).toBeOnTheScreen();
  });

  it('M01-R17 offers a retry when the list cannot load', async () => {
    const list = jest
      .fn<ReturnType<DevicesApi['list']>, []>()
      .mockResolvedValueOnce({ ok: false, error: 'unknown' })
      .mockResolvedValueOnce({ ok: true, devices: [tablet] });
    await render(fakeApi([], { list }));

    await fireEvent.press(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Tableta de la casa')).toBeOnTheScreen();
  });
});
