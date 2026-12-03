import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { ConsentsApi, ConsentState } from './consents-api';
import { ConsentSettings } from './ConsentSettings';

const TZ = 'America/Costa_Rica';
const day = (iso: string) =>
  new Intl.DateTimeFormat('es-CR', { dateStyle: 'medium', timeZone: TZ }).format(new Date(iso));

const state = (overrides: Partial<ConsentState>): ConsentState => ({
  type: 'terms',
  studentId: null,
  version: '1.0',
  granted: true,
  decidedAt: '2026-10-01T15:00:00Z',
  currentVersion: '1.0',
  ...overrides,
});

const documents = ['terms', 'privacy_policy', 'minor_profile', 'ai_processing'].map((type) => ({
  type,
  version: '1.0',
  url: `https://example.test/${type}`,
}));

const allGranted: ConsentState[] = [
  state({ type: 'terms' }),
  state({ type: 'privacy_policy' }),
  state({ type: 'minor_profile', studentId: 's1' }),
  state({ type: 'ai_processing', studentId: 's1' }),
];

function fakeApi(
  consents: ConsentState[],
  overrides: Partial<ConsentsApi> = {},
): jest.Mocked<ConsentsApi> {
  return {
    listConsents: jest.fn(async () => consents),
    listStudents: jest.fn(async () => [{ id: 's1', displayName: 'Sofía' }]),
    getLegalDocuments: jest.fn(async () => documents),
    record: jest.fn(async (request) => ({
      ok: true as const,
      state: state({
        type: request.type,
        studentId: request.studentId ?? null,
        version: request.version,
        granted: request.granted,
        decidedAt: '2026-12-03T15:00:00Z',
      }),
    })),
    ...overrides,
  } as jest.Mocked<ConsentsApi>;
}

const render = (
  api: ConsentsApi,
  {
    confirm = jest.fn(async () => true),
    openDocument = jest.fn(),
    focus,
  }: {
    confirm?: jest.Mock;
    openDocument?: jest.Mock;
    focus?: { consent: 'ai_processing'; studentId: string | null };
  } = {},
) =>
  renderWithProviders(
    <ConsentSettings
      api={api}
      confirm={confirm}
      openDocument={openDocument}
      focus={focus}
      timeZone={TZ}
    />,
  );

describe('M01-R15 Ajustes consents', () => {
  it('M01-R15 shows the account consents and each student consent with its state', async () => {
    const openDocument = jest.fn();
    await render(fakeApi(allGranted), { openDocument });

    expect(await screen.findByRole('header', { name: 'Cuenta de la familia' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Sofía' })).toBeOnTheScreen();

    const ai = screen.getByTestId('consent-ai_processing:s1');
    expect(within(ai).getByText('Uso de inteligencia artificial')).toBeOnTheScreen();
    expect(
      within(ai).getByText(`Aceptada el ${day('2026-10-01T15:00:00Z')} · versión 1.0`),
    ).toBeOnTheScreen();
    // The summary names the student, as when the consent was given.
    expect(within(ai).getByText(/preparar las clases de Sofía/)).toBeOnTheScreen();

    await fireEvent.press(
      within(ai).getByRole('link', { name: 'Leer completo: Uso de inteligencia artificial' }),
    );
    expect(openDocument).toHaveBeenCalledWith('https://example.test/ai_processing');
  });

  it('M01-R15 withdraws a consent only after the guardian confirms the consequence', async () => {
    const api = fakeApi(allGranted);
    const confirm = jest.fn(async () => true);
    await render(api, { confirm });

    await fireEvent.press(
      await screen.findByRole('button', {
        name: 'Retirar: Uso de inteligencia artificial de Sofía',
      }),
    );

    await waitFor(() =>
      expect(api.record).toHaveBeenCalledWith({
        type: 'ai_processing',
        version: '1.0',
        granted: false,
        studentId: 's1',
      }),
    );
    expect(confirm).toHaveBeenCalledWith({
      title: '¿Retirar «Uso de inteligencia artificial»?',
      message: 'Sofía no podrá tener clases hasta que la vuelva a autorizar.',
      confirmLabel: 'Retirar',
      cancelLabel: 'Cancelar',
    });
    const ai = screen.getByTestId('consent-ai_processing:s1');
    expect(
      await within(ai).findByText(`Retirada el ${day('2026-12-03T15:00:00Z')}`),
    ).toBeOnTheScreen();
    expect(within(ai).getByRole('button', { name: /^Aceptar de nuevo/ })).toBeOnTheScreen();
  });

  it('M01-R15 keeps the consent when the guardian cancels', async () => {
    const api = fakeApi(allGranted);
    await render(api, { confirm: jest.fn(async () => false) });

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Retirar: Términos y condiciones' }),
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Retirar: Términos y condiciones' })).toBeEnabled(),
    );
    expect(api.record).not.toHaveBeenCalled();
  });

  it('M01-R15 gives a withdrawn consent again for the current version, without a confirmation', async () => {
    const api = fakeApi([
      state({ type: 'terms' }),
      state({ type: 'privacy_policy' }),
      state({ type: 'minor_profile', studentId: 's1' }),
      state({ type: 'ai_processing', studentId: 's1', granted: false }),
    ]);
    const confirm = jest.fn(async () => true);
    await render(api, { confirm });

    await fireEvent.press(
      await screen.findByRole('button', {
        name: 'Aceptar de nuevo: Uso de inteligencia artificial de Sofía',
      }),
    );

    await waitFor(() =>
      expect(api.record).toHaveBeenCalledWith({
        type: 'ai_processing',
        version: '1.0',
        granted: true,
        studentId: 's1',
      }),
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(
      await screen.findByRole('button', {
        name: 'Retirar: Uso de inteligencia artificial de Sofía',
      }),
    ).toBeOnTheScreen();
  });

  it('M01-R15 asks to accept a new document version', async () => {
    const api = fakeApi(
      [state({ type: 'terms', version: '1.0', currentVersion: '1.1' }), ...allGranted.slice(1)],
      {
        getLegalDocuments: jest.fn(async () =>
          documents.map((d) => (d.type === 'terms' ? { ...d, version: '1.1' } : d)),
        ),
      },
    );
    await render(api, {});

    const terms = await screen.findByTestId('consent-terms:account');
    expect(
      within(terms).getByText('Hay una versión nueva (1.1). Revísela y acéptela para seguir.'),
    ).toBeOnTheScreen();
    await fireEvent.press(
      within(terms).getByRole('button', {
        name: 'Aceptar la versión nueva: Términos y condiciones',
      }),
    );

    await waitFor(() =>
      expect(api.record).toHaveBeenCalledWith({ type: 'terms', version: '1.1', granted: true }),
    );
  });

  it('M01-R16 names the consent and the student that a CONSENT_REQUIRED response sent here', async () => {
    await render(fakeApi(allGranted), {
      focus: { consent: 'ai_processing', studentId: 's1' },
    });

    expect(
      await screen.findByText(
        'Para que Sofía siga con las clases, revise esta autorización: Uso de inteligencia artificial.',
      ),
    ).toBeOnTheScreen();
  });

  it('M01-R17 reloads and explains when the document changed while the screen was open', async () => {
    const api = fakeApi(allGranted, {
      record: jest.fn(async () => ({ ok: false as const, error: 'outdated' as const })),
    });
    await render(api, {});

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Retirar: Términos y condiciones' }),
    );

    expect(
      await screen.findByText('Este documento cambió. Revise la versión nueva.'),
    ).toBeOnTheScreen();
    await waitFor(() => expect(api.listConsents).toHaveBeenCalledTimes(2));
  });

  it('M01-R17 offers a retry when the consents cannot load', async () => {
    const listConsents = jest
      .fn<Promise<ConsentState[]>, []>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(allGranted);
    await render(fakeApi([], { listConsents }), {});

    await fireEvent.press(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('header', { name: 'Sofía' })).toBeOnTheScreen();
  });
});
