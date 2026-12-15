import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';
import { expectNamedControls } from '@/test/a11y';

import { MaterialCamera, type MaterialCameraProps } from './MaterialCamera';

type Permission = { granted: boolean; canAskAgain: boolean } | null;

const mockTake = jest.fn();
const mockRequest = jest.fn();
let mockPermission: Permission = { granted: true, canAskAgain: true };
let mockCameraProps: { onCameraReady?: () => void; onMountError?: () => void } = {};

jest.mock('expo-camera', () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  return {
    useCameraPermissions: () => [mockPermission, mockRequest],
    CameraView: forwardRef(function MockCamera(props: typeof mockCameraProps, ref) {
      mockCameraProps = props;
      useImperativeHandle(ref, () => ({ takePictureAsync: mockTake }));
      return null;
    }),
  };
});

let shots = 0;
beforeEach(() => {
  shots = 0;
  mockPermission = { granted: true, canAskAgain: true };
  mockTake.mockReset().mockImplementation(async () => {
    shots += 1;
    return { uri: `file:///cache/Camera/shot-${shots}.jpg`, width: 3024, height: 4032, exif: {} };
  });
  mockRequest.mockReset();
});

function setup(props: Partial<MaterialCameraProps> = {}) {
  const handlers = {
    onDone: jest.fn(),
    onCancel: jest.fn(),
    isDark: jest.fn(async () => false as boolean | null),
    confirm: jest.fn(async () => true),
    removeFile: jest.fn(async (_uri: string) => undefined),
    openSettings: jest.fn(),
    log: { event: jest.fn() } as never,
  };
  return {
    ...handlers,
    render: () => renderWithProviders(<MaterialCamera maxPages={10} {...handlers} {...props} />),
  };
}

const ready = () =>
  act(() => {
    mockCameraProps.onCameraReady?.();
  });

describe('M03-R05 in-app camera', () => {
  it('M03-R05 takes several pages in a row and goes back with them', async () => {
    const camera = setup();
    await camera.render();
    expect(screen.getByRole('button', { name: 'Tomar foto de la página 1' })).toBeDisabled();
    expect(
      screen.getByText('Tome fotos solo de páginas del libro o cuaderno, nunca de personas.'),
    ).toBeOnTheScreen();
    await ready();
    // M03-AC11: every control here has a name for screen readers.
    expectNamedControls();

    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto de la página 1' }));
    expect(await screen.findByText('Página 2 · que se vea completa')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto de la página 2' }));
    expect(await screen.findByLabelText('Última foto, 2 en total')).toBeOnTheScreen();
    expect(mockTake).toHaveBeenCalledWith({ quality: 1, exif: true });

    await fireEvent.press(screen.getByRole('button', { name: 'Listo (2)' }));
    expect(camera.onDone).toHaveBeenCalledWith([
      { kind: 'image', uri: 'file:///cache/Camera/shot-1.jpg', width: 3024, height: 4032 },
      { kind: 'image', uri: 'file:///cache/Camera/shot-2.jpg', width: 3024, height: 4032 },
    ]);
    expect(camera.removeFile).not.toHaveBeenCalled();
  });

  it('M03-R05 warns about a dark photo: retaking deletes it, keeping adds it', async () => {
    const camera = setup();
    camera.isDark.mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    await camera.render();
    await ready();

    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto de la página 1' }));
    expect(
      await screen.findByText('Esta foto quedó oscura. ¿La tomamos otra vez?'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tomar otra vez' }));
    expect(camera.removeFile).toHaveBeenCalledWith('file:///cache/Camera/shot-1.jpg');
    expect(screen.getByRole('button', { name: 'Listo (0)' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto de la página 1' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Usarla así' }));
    expect(screen.getByRole('button', { name: 'Listo (1)' })).toBeEnabled();
  });

  it('stops at the pages that still fit in the tray', async () => {
    const camera = setup({ maxPages: 1 });
    await camera.render();
    await ready();
    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto de la página 1' }));
    expect(await screen.findByText('No caben más páginas en este material.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Tomar foto de la página 1' })).toBeDisabled();
  });

  it('M03-R20 asks before discarding the photos taken, then deletes them', async () => {
    const camera = setup();
    camera.confirm.mockResolvedValueOnce(false);
    await camera.render();
    await ready();
    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto de la página 1' }));
    await screen.findByLabelText('Última foto, 1 en total');

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(camera.confirm).toHaveBeenCalledTimes(1));
    expect(camera.onCancel).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(camera.onCancel).toHaveBeenCalled());
    expect(camera.removeFile).toHaveBeenCalledWith('file:///cache/Camera/shot-1.jpg');
  });

  it('asks for the camera permission', async () => {
    mockPermission = { granted: false, canAskAgain: true };
    const camera = setup();
    await camera.render();
    expect(screen.getByRole('header', { name: 'Frankie necesita la cámara' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Permitir la cámara' }));
    expect(mockRequest).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(camera.onCancel).toHaveBeenCalled();
  });

  it('leads to the settings when the camera is blocked', async () => {
    mockPermission = { granted: false, canAskAgain: false };
    const camera = setup();
    await camera.render();
    expect(screen.getByText(/La cámara está bloqueada para Frankie/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir ajustes' }));
    expect(camera.openSettings).toHaveBeenCalled();
  });

  it('M03-R16 speaks to a student with "tú"', async () => {
    mockPermission = { granted: false, canAskAgain: false };
    const camera = setup({ student: true });
    await camera.render();
    expect(screen.getByText(/Pídele a tu encargado que la active/)).toBeOnTheScreen();

    mockPermission = { granted: true, canAskAgain: true };
    const again = setup({ student: true });
    await again.render();
    expect(
      screen.getByText('Toma fotos solo de páginas del libro o cuaderno, nunca de personas.'),
    ).toBeOnTheScreen();
  });

  it('says the camera could not open', async () => {
    const camera = setup();
    await camera.render();
    await act(() => {
      mockCameraProps.onMountError?.();
    });
    expect(
      screen.getByText('No pudimos abrir la cámara. Vuelva y use la Galería.'),
    ).toBeOnTheScreen();
  });
});
