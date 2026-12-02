import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';

import type { SchoolsApi, SchoolSummary } from '@/features/students/students-api';
import { renderWithProviders } from '@/test/render';

import { SchoolSearch, SEARCH_DEBOUNCE_MS, type SchoolValue } from './SchoolSearch';

const SCHOOLS: SchoolSummary[] = [
  { id: '11111111-1111-1111-1111-111111111111', name: 'Escuela República de Chile' },
  { id: '22222222-2222-2222-2222-222222222222', name: 'Escuela Juan Rafael Mora' },
];

function Harness({ api, onChange }: { api: SchoolsApi; onChange: (v: SchoolValue) => void }) {
  const [value, setValue] = useState<SchoolValue>({ kind: 'none' });
  return (
    <SchoolSearch
      api={api}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

async function setup(search: SchoolsApi['search'] = jest.fn(async () => SCHOOLS)) {
  const api = { search: jest.fn(search) };
  const onChange = jest.fn();
  await renderWithProviders(<Harness api={api} onChange={onChange} />);
  const field = () => screen.getByLabelText('Escuela o colegio');
  return { api, onChange, field };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('M01-R05 SchoolSearch', () => {
  it('M01-AC13 does not search with fewer than 2 characters', async () => {
    const { api, field } = await setup();
    await fireEvent.changeText(field(), 'E');
    await wait(SEARCH_DEBOUNCE_MS + 100);
    expect(api.search).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'No está en la lista' })).toBeNull();
  });

  it('M01-AC13 from 2 characters it shows matching schools (debounced) and picks one', async () => {
    const { api, onChange, field } = await setup();
    await fireEvent.changeText(field(), 'Es');
    await fireEvent.changeText(field(), 'Escuela');
    const result = await screen.findByRole('button', { name: 'Escuela Juan Rafael Mora' });
    expect(api.search).toHaveBeenCalledTimes(1);
    expect(api.search).toHaveBeenCalledWith('Escuela');
    // "No está en la lista" is always the last row.
    const rows = screen.getAllByRole('button');
    expect(rows[rows.length - 1]).toHaveAccessibleName('No está en la lista');

    await fireEvent.press(result);
    expect(onChange).toHaveBeenLastCalledWith({
      kind: 'catalog',
      id: SCHOOLS[1]?.id,
      name: 'Escuela Juan Rafael Mora',
    });
    expect(screen.getByText('Escuela Juan Rafael Mora')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Escuela o colegio')).toBeNull();
  });

  it('M01-AC13 "No está en la lista" turns the field into a typed school name', async () => {
    const { onChange, field } = await setup(jest.fn(async () => []));
    await fireEvent.changeText(field(), 'Escuelita');
    expect(await screen.findByText('No encontramos escuelas con ese nombre.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'No está en la lista' }));
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'manual', name: 'Escuelita' });

    const manual = screen.getByLabelText('Nombre de la escuela o colegio');
    await fireEvent.changeText(manual, 'Escuelita del Valle');
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'manual', name: 'Escuelita del Valle' });

    await fireEvent.press(screen.getByRole('button', { name: 'Buscar en la lista' }));
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'none' });
    expect(screen.getByLabelText('Escuela o colegio')).toHaveDisplayValue('Escuelita del Valle');
  });

  it('M01-R17 a failed search still lets the guardian type the name', async () => {
    const { field } = await setup(jest.fn(async () => Promise.reject(new Error('offline'))));
    await fireEvent.changeText(field(), 'Liceo');
    expect(
      await screen.findByText('No pudimos buscar en este momento. Puede escribir el nombre usted.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'No está en la lista' })).toBeOnTheScreen();
  });

  it('M01-R05 only shows results for the text typed now', async () => {
    let resolveFirst: (schools: SchoolSummary[]) => void = () => undefined;
    const search = jest
      .fn<Promise<SchoolSummary[]>, [string]>()
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockImplementation(async () => [SCHOOLS[0] as SchoolSummary]);
    const { field } = await setup(search);
    await fireEvent.changeText(field(), 'Escuela J');
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    await fireEvent.changeText(field(), 'Escuela R');
    expect(await screen.findByRole('button', { name: SCHOOLS[0]?.name })).toBeOnTheScreen();
    resolveFirst([SCHOOLS[1] as SchoolSummary]);
    await wait(50);
    expect(screen.queryByRole('button', { name: SCHOOLS[1]?.name })).toBeNull();
  });
});
