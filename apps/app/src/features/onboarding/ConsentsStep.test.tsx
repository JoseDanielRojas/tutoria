import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { DraftStore, FamilyDraft } from './family-draft';
import type { CreateFamilyResult, LegalDocument, OnboardingApi } from './onboarding-api';
import { ConsentsStep } from './ConsentsStep';

const DOCS: LegalDocument[] = [
  { type: 'terms', version: '1.0', url: 'https://tutoria.app/legal/terminos/1.0' },
  { type: 'privacy_policy', version: '1.2', url: 'https://tutoria.app/legal/privacidad/1.2' },
  { type: 'ai_processing', version: '1.0', url: 'https://tutoria.app/legal/uso-ia/1.0' },
];

function fakeApi(overrides: Partial<OnboardingApi> = {}): jest.Mocked<OnboardingApi> {
  return {
    getLegalDocuments: jest.fn(async () => DOCS),
    createFamily: jest.fn(async (): Promise<CreateFamilyResult> => ({ ok: true })),
    ...overrides,
  } as jest.Mocked<OnboardingApi>;
}

function fakeDraft(
  draft: FamilyDraft | null = {
    familyName: 'Familia Rojas',
    timezone: 'America/Costa_Rica',
  },
): jest.Mocked<DraftStore> {
  return {
    load: jest.fn(async () => draft),
    save: jest.fn(async (_draft: FamilyDraft) => undefined),
    clear: jest.fn(async () => undefined),
  };
}

async function setup({ api = fakeApi(), draft = fakeDraft() } = {}) {
  const props = {
    onCreated: jest.fn(),
    onMissingFamily: jest.fn(),
    onBack: jest.fn(),
    openDocument: jest.fn(),
  };
  await renderWithProviders(<ConsentsStep {...props} api={api} draftStore={draft} />);
  return { api, draft, ...props };
}

const continueButton = () => screen.getByRole('button', { name: 'Continuar' });
const terms = () => screen.getByRole('checkbox', { name: 'Acepto los términos y condiciones' });
const privacy = () => screen.getByRole('checkbox', { name: 'Acepto la política de privacidad' });

describe('M01-R04 account consents step', () => {
  it('M01-AC03 shows each consent unchecked, with its version and summary', async () => {
    await setup();
    expect(await screen.findByText('Términos y condiciones')).toBeOnTheScreen();
    expect(screen.getByText('Política de privacidad')).toBeOnTheScreen();
    expect(screen.getByText('v1.0')).toBeOnTheScreen();
    expect(screen.getByText('v1.2')).toBeOnTheScreen();
    expect(screen.getByText(/Usted administra la cuenta de su familia/)).toBeOnTheScreen();
    expect(terms()).not.toBeChecked();
    expect(privacy()).not.toBeChecked();
    // Student consents belong to the student step, not here.
    expect(screen.queryByText(/inteligencia artificial/)).toBeNull();
  });

  it('M01-AC03 keeps "Continuar" disabled until every required consent is checked', async () => {
    const { api } = await setup();
    await screen.findByText('Términos y condiciones');
    expect(continueButton()).toBeDisabled();
    await fireEvent.press(terms());
    expect(terms()).toBeChecked();
    expect(continueButton()).toBeDisabled();
    await fireEvent.press(privacy());
    expect(continueButton()).toBeEnabled();
    await fireEvent.press(terms());
    expect(continueButton()).toBeDisabled();
    expect(api.createFamily).not.toHaveBeenCalled();
  });

  it('M01-R04 opens the full text of a document', async () => {
    const { openDocument } = await setup();
    await screen.findByText('Términos y condiciones');
    await fireEvent.press(
      screen.getByRole('link', { name: 'Leer completo: Política de privacidad' }),
    );
    expect(openDocument).toHaveBeenCalledWith('https://tutoria.app/legal/privacidad/1.2');
  });

  it('M01-R04 creates the family with the draft and the shown versions, then moves on', async () => {
    const { api, draft, onCreated } = await setup();
    await screen.findByText('Términos y condiciones');
    await fireEvent.press(terms());
    await fireEvent.press(privacy());
    await fireEvent.press(continueButton());
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(api.createFamily).toHaveBeenCalledWith({
      familyName: 'Familia Rojas',
      timezone: 'America/Costa_Rica',
      consents: [
        { type: 'terms', version: '1.0', granted: true },
        { type: 'privacy_policy', version: '1.2', granted: true },
      ],
    });
    expect(draft.clear).toHaveBeenCalled();
  });

  it('M01-R04 an existing family (CONFLICT profile_exists) also moves on', async () => {
    const api = fakeApi({
      createFamily: jest.fn(async (): Promise<CreateFamilyResult> => ({
        ok: false,
        error: 'alreadyCreated',
      })),
    });
    const { onCreated } = await setup({ api });
    await screen.findByText('Términos y condiciones');
    await fireEvent.press(terms());
    await fireEvent.press(privacy());
    await fireEvent.press(continueButton());
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
  });

  it('M01-R17 a network failure shows a calm message and keeps the choices', async () => {
    const api = fakeApi({
      createFamily: jest.fn(async (): Promise<CreateFamilyResult> => ({
        ok: false,
        error: 'offline',
      })),
    });
    const { onCreated } = await setup({ api });
    await screen.findByText('Términos y condiciones');
    await fireEvent.press(terms());
    await fireEvent.press(privacy());
    await fireEvent.press(continueButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sin conexión. Revise su internet y vuelva a intentarlo.',
    );
    expect(terms()).toBeChecked();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('M01-R04 without a family draft it goes back to the family step', async () => {
    const { api, onMissingFamily } = await setup({ draft: fakeDraft(null) });
    await screen.findByText('Términos y condiciones');
    await fireEvent.press(terms());
    await fireEvent.press(privacy());
    await fireEvent.press(continueButton());
    await waitFor(() => expect(onMissingFamily).toHaveBeenCalled());
    expect(api.createFamily).not.toHaveBeenCalled();
  });

  it('M01-R04 when the documents cannot be loaded it offers a retry and no consent', async () => {
    const api = fakeApi({
      getLegalDocuments: jest
        .fn<Promise<LegalDocument[]>, []>()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue(DOCS),
    });
    await setup({ api });
    expect(await screen.findByText('No pudimos cargar los documentos.')).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(continueButton()).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Términos y condiciones')).toBeOnTheScreen();
  });
});
