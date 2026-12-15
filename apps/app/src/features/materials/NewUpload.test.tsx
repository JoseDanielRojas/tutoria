import type { Student } from '@tutoria/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, screen, fireEvent, waitFor } from '@testing-library/react-native';

import type { M1Result } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { MOCK_IDS, mockStudent } from '@/api/mocks/m1';
import { MOCK_M3_IDS, mockSubject } from '@/api/mocks/m3';
import { renderWithProviders } from '@/test/render';
import { expectNamedControls } from '@/test/a11y';

import { createCameraHandoff } from './camera-handoff';
import { NewUpload, type NewUploadProps } from './NewUpload';
import type { PageSources } from './page-sources';
import type { PickedPage, PrepareResult } from './prepare-image';
import type { UploadJob } from './upload-queue';

const MATEO = '1f2e3d4c-5b6a-4789-8a0b-1c2d3e4f5a6b';
const ok = <T,>(data: T): Promise<M1Result<T>> => Promise.resolve({ ok: true, data });

const picked = (n: number): PickedPage => ({
  kind: 'image',
  uri: `file:///picked/p${n}.heic`,
  width: 4000,
  height: 3000,
});

/** Photos become `file:///cache/pN.jpg`; a PDF goes through the real size check. */
async function fakePrepare(page: PickedPage): Promise<PrepareResult> {
  if (page.kind === 'pdf') {
    const { preparePage } = jest.requireActual<typeof import('./prepare-image')>('./prepare-image');
    return preparePage(page, { log: { event: jest.fn() } as never });
  }
  return {
    ok: true,
    page: {
      uri: page.uri.replace('picked', 'cache').replace('.heic', '.jpg'),
      contentType: 'image/jpeg',
      sizeBytes: 1000,
    },
  };
}

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

function setup({
  students = [mockStudent()],
  camera = false,
  photos = [picked(1), picked(2)],
  pdf = null,
  started = true,
  confirmed = true,
  ...props
}: {
  students?: Student[];
  camera?: boolean;
  photos?: PickedPage[];
  pdf?: PickedPage | null;
  started?: boolean;
  confirmed?: boolean;
} & Partial<NewUploadProps> = {}) {
  const sources: jest.Mocked<PageSources> = {
    pickPhotos: jest.fn(async (_limit: number) => photos),
    pickPdf: jest.fn(async () => pdf),
  };
  const start = jest.fn((_job: UploadJob) => started);
  const removeFile = jest.fn(async (_uri: string) => undefined);
  const confirm = jest.fn(async () => confirmed);
  const onStarted = jest.fn();
  const onOpenCamera = jest.fn();
  const api = {
    listSubjects: jest.fn(() =>
      ok({
        subjects: [
          mockSubject(),
          mockSubject({ id: MOCK_M3_IDS.science, nameEs: 'Ciencias', enrolled: false }),
        ],
      }),
    ),
    createUpload: jest.fn(),
    createMaterial: jest.fn(),
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  const ui = (
    <QueryClientProvider client={client}>
      <NewUpload
        onBack={jest.fn()}
        onStarted={onStarted}
        onOpenCamera={onOpenCamera}
        sources={sources}
        prepare={fakePrepare}
        queue={{ start }}
        hasCamera={async () => camera}
        confirm={confirm}
        removeFile={removeFile}
        m1={{ listStudents: jest.fn(() => ok({ students })) } as never}
        api={api as unknown as M3Api}
        {...props}
      />
    </QueryClientProvider>
  );
  return { ui, sources, start, removeFile, confirm, onStarted, onOpenCamera, api };
}

const submit = (name: RegExp | string) => screen.getByRole('button', { name });

describe('M03-R03 new upload', () => {
  it('M03-AC12 offers only "Galería" and "PDF" without a camera', async () => {
    const { ui } = setup({ camera: false });
    await renderWithProviders(ui);
    expect(await screen.findByRole('button', { name: 'Galería' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'PDF' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Tomar foto' })).toBeNull();
    expect(
      screen.getByText('Tome fotos solo de páginas del libro o cuaderno, nunca de personas.'),
    ).toBeOnTheScreen();
  });

  it('M03-R05 opens the camera with the room left and adds the photos it hands back', async () => {
    const handoff = createCameraHandoff();
    const { ui, onOpenCamera, removeFile } = setup({ camera: true, photos: [picked(1)], handoff });
    await renderWithProviders(ui);
    await fireEvent.press(await screen.findByRole('button', { name: 'Galería' }));
    await screen.findByLabelText('Página 1 de 1');

    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto' }));
    await waitFor(() => expect(onOpenCamera).toHaveBeenCalledWith(9));

    await act(async () => {
      handoff.deliver([picked(7), picked(8)]);
    });
    expect(await screen.findByLabelText('Página 3 de 3')).toBeOnTheScreen();
    // The camera originals go once prepared; the gallery photo is the user's own file.
    expect(removeFile.mock.calls).toEqual([['file:///picked/p7.heic'], ['file:///picked/p8.heic']]);
  });

  it('M03-R03 preselects the only student, offers "No sé" and the enrolled subjects', async () => {
    const { ui } = setup();
    await renderWithProviders(ui);
    expect(await screen.findByRole('radio', { name: 'Sofi' })).toBeChecked();
    expect(await screen.findByRole('radio', { name: 'Matemáticas' })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'No sé' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Ciencias' })).toBeNull();
    expect(submit('Subir 0 páginas')).toBeDisabled();
  });

  it('M03-R03 adds gallery photos, reorders and removes them, then queues them in order', async () => {
    const { ui, start, removeFile, onStarted, sources } = setup({
      photos: [picked(1), picked(2), picked(3)],
    });
    await renderWithProviders(ui);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Matemáticas' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Galería' }));

    expect(await screen.findByLabelText('Página 3 de 3')).toBeOnTheScreen();
    // M03-AC11: every control here has a name for screen readers.
    expectNamedControls();
    expect(sources.pickPhotos).toHaveBeenCalledWith(10);
    await fireEvent.press(screen.getByRole('button', { name: 'Mover la página 3 antes' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Quitar la página 1' }));
    expect(removeFile).toHaveBeenCalledWith('file:///cache/p1.jpg');

    await fireEvent.press(submit('Subir 2 páginas'));
    expect(start).toHaveBeenCalledWith({
      auth: 'guardian',
      studentId: MOCK_IDS.student,
      subjectHint: MOCK_M3_IDS.math,
      pages: [
        { page: expect.objectContaining({ uri: 'file:///cache/p3.jpg' }), deleteAfterUpload: true },
        { page: expect.objectContaining({ uri: 'file:///cache/p2.jpg' }), deleteAfterUpload: true },
      ],
    });
    expect(onStarted).toHaveBeenCalled();
  });

  it('M03-R16 a student uploads for themself, with "tú" and the student session', async () => {
    const listStudents = jest.fn(() => ok({ students: [mockStudent()] }));
    const { ui, start, api } = setup({
      student: { id: MOCK_IDS.student },
      m1: { listStudents } as never,
    });
    await renderWithProviders(ui);

    expect(await screen.findByRole('radio', { name: 'Matemáticas' })).toBeOnTheScreen();
    expect(screen.queryByRole('radiogroup', { name: '¿Para quién?' })).toBeNull();
    expect(listStudents).not.toHaveBeenCalled();
    expect(api.listSubjects).toHaveBeenCalledWith('student', MOCK_IDS.student);
    expect(screen.getByText('Agrega fotos de las páginas o un PDF.')).toBeOnTheScreen();
    expect(
      screen.getByText('Toma fotos solo de páginas del libro o cuaderno, nunca de personas.'),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Galería' }));
    await screen.findByLabelText('Página 2 de 2');
    await fireEvent.press(submit('Subir 2 páginas'));
    expect(start).toHaveBeenCalledWith(
      expect.objectContaining({ auth: 'student', studentId: MOCK_IDS.student }),
    );
  });

  it('M03-R15 uploading a failed material again keeps its subject, even if not enrolled', async () => {
    const { ui, start } = setup({ initialSubjectHint: MOCK_M3_IDS.science });
    await renderWithProviders(ui);
    expect(await screen.findByRole('radio', { name: 'Ciencias' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'No sé' })).not.toBeChecked();

    await fireEvent.press(screen.getByRole('button', { name: 'Galería' }));
    await screen.findByLabelText('Página 2 de 2');
    await fireEvent.press(submit('Subir 2 páginas'));
    expect(start).toHaveBeenCalledWith(
      expect.objectContaining({ subjectHint: MOCK_M3_IDS.science }),
    );
  });

  it('M03-AC09 refuses a 25 MB PDF when it is picked, with no request', async () => {
    const { ui, start, api } = setup({
      pdf: { kind: 'pdf', uri: 'file:///picked/big.pdf', sizeBytes: 25_000_000 },
    });
    await renderWithProviders(ui);
    await fireEvent.press(await screen.findByRole('button', { name: 'PDF' }));
    expect(
      await screen.findByText('Este PDF es muy grande. El máximo es 20 MB.'),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Documento PDF/)).toBeNull();
    expect(start).not.toHaveBeenCalled();
    expect(api.createUpload).not.toHaveBeenCalled();
  });

  it('M03-R03 replaces photos with a PDF only after confirming', async () => {
    const pdf: PickedPage = { kind: 'pdf', uri: 'file:///picked/doc.pdf', sizeBytes: 2_000_000 };
    const { ui, confirm, removeFile, start } = setup({
      photos: [picked(1)],
      pdf,
      confirmed: false,
    });
    await renderWithProviders(ui);
    await fireEvent.press(await screen.findByRole('button', { name: 'Galería' }));
    expect(await screen.findByLabelText('Página 1 de 1')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'PDF' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Página 1 de 1')).toBeOnTheScreen();

    confirm.mockResolvedValueOnce(true);
    await fireEvent.press(screen.getByRole('button', { name: 'PDF' }));
    expect(await screen.findByLabelText('Documento PDF, 2.0 MB')).toBeOnTheScreen();
    expect(removeFile).toHaveBeenCalledWith('file:///cache/p1.jpg');

    await fireEvent.press(submit('Subir PDF'));
    expect(start.mock.calls[0]![0].pages).toEqual([
      {
        page: {
          uri: 'file:///picked/doc.pdf',
          contentType: 'application/pdf',
          sizeBytes: 2_000_000,
        },
        deleteAfterUpload: true,
      },
    ]);
  });

  it('M03-R03 asks for the student when the family has several, unless one was chosen', async () => {
    const students = [mockStudent(), mockStudent({ id: MATEO, displayName: 'Mateo' })];
    const first = setup({ students });
    const view = await renderWithProviders(first.ui);
    await fireEvent.press(await screen.findByRole('button', { name: 'Galería' }));
    await screen.findByLabelText('Página 2 de 2');
    expect(screen.getByRole('radio', { name: 'Sofi' })).not.toBeChecked();
    expect(submit('Subir 2 páginas')).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Mateo' }));
    expect(submit('Subir 2 páginas')).toBeEnabled();
    await view.unmount();

    const second = setup({ students, initialStudentId: MATEO });
    await renderWithProviders(second.ui);
    expect(await screen.findByRole('radio', { name: 'Mateo' })).toBeChecked();
  });

  it('says an upload is already pending, and keeps the pages', async () => {
    const { ui, onStarted, removeFile } = setup({ started: false });
    await renderWithProviders(ui);
    await fireEvent.press(await screen.findByRole('button', { name: 'Galería' }));
    await screen.findByLabelText('Página 2 de 2');
    await fireEvent.press(submit('Subir 2 páginas'));
    expect(screen.getByText('Ya hay una subida en curso. Espere a que termine.')).toBeOnTheScreen();
    expect(onStarted).not.toHaveBeenCalled();
    expect(removeFile).not.toHaveBeenCalled();
  });

  it('M03-R20 deletes the prepared pages when leaving without uploading', async () => {
    const { ui, removeFile } = setup();
    const view = await renderWithProviders(ui);
    await fireEvent.press(await screen.findByRole('button', { name: 'Galería' }));
    await screen.findByLabelText('Página 2 de 2');
    await view.unmount();
    expect(removeFile.mock.calls).toEqual([['file:///cache/p1.jpg'], ['file:///cache/p2.jpg']]);
  });
});
