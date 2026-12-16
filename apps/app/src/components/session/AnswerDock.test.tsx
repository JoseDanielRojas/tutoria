import type { UiQuestion } from '@tutoria/contracts';
import { fireEvent, screen } from '@testing-library/react-native';

import { expectNamedControls } from '@/test/a11y';
import { renderWithProviders } from '@/test/render';

import { AnswerDock } from './AnswerDock';

const QUESTION_ID = 'f1e2d3c4-b5a6-4978-8a9b-0c1d2e3f4a5b';

const question = (overrides: Partial<UiQuestion>): UiQuestion => ({
  kind: 'question',
  questionId: QUESTION_ID,
  type: 'single_choice',
  stem: '¿Cuánto es 2 + 2?',
  difficulty: 1,
  allowPhoto: false,
  allowDictation: false,
  ...overrides,
});

async function renderDock(q: UiQuestion | null, busy = false) {
  const onSend = jest.fn();
  await renderWithProviders(<AnswerDock question={q} busy={busy} onSend={onSend} />);
  return onSend;
}

describe('M05-AC04 true / false with justification', () => {
  it('keeps «Enviar» disabled until a side and a justification are given', async () => {
    const onSend = await renderDock(
      question({ type: 'true_false_justify', stem: '1/2 y 2/4 valen lo mismo.' }),
    );
    const send = screen.getByRole('button', { name: 'Enviar' });
    expect(send).toBeDisabled();
    expect(screen.queryByLabelText('¿Por qué?')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: 'Verdadero' }));
    expect(send).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('¿Por qué?'), '   ');
    expect(send).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('¿Por qué?'), ' Multipliqué por 2. ');
    expect(send).toBeEnabled();

    await fireEvent.press(send);
    expect(onSend).toHaveBeenCalledWith({
      kind: 'choice',
      questionId: QUESTION_ID,
      optionIds: ['true'],
      justification: 'Multipliqué por 2.',
    });
  });
});

describe('M05-R12 answer controls', () => {
  const options = [
    { id: 'a', text: '3' },
    { id: 'b', text: '4' },
    { id: 'c', text: '😀 cuatro' },
  ];

  it('single choice: one pick, the new one replaces the old', async () => {
    const onSend = await renderDock(question({ options }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Opción A: 3' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Opción B: 4' }));
    expect(screen.getByRole('radio', { name: 'Opción A: 3' })).not.toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(onSend).toHaveBeenCalledWith({
      kind: 'choice',
      questionId: QUESTION_ID,
      optionIds: ['b'],
    });
  });

  it('multiple choice: checkboxes, sent in the order shown', async () => {
    const onSend = await renderDock(question({ type: 'multiple_choice', options }));
    expect(screen.getByText('Puedes elegir varias.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Opción C: 😀 cuatro' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Opción B: 4' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(onSend).toHaveBeenCalledWith({
      kind: 'choice',
      questionId: QUESTION_ID,
      optionIds: ['b', 'c'],
    });
  });

  it('short and open answers send typed text', async () => {
    const onSend = await renderDock(question({ type: 'open_answer', stem: 'Explica qué es.' }));
    const send = screen.getByRole('button', { name: 'Enviar' });
    expect(send).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Escribe tu respuesta'), ' Valen igual ');
    await fireEvent.press(send);
    expect(onSend).toHaveBeenCalledWith({ kind: 'text', text: 'Valen igual', via: 'keyboard' });
  });

  it('disables the control while a turn is in flight', async () => {
    await renderDock(question({ options }), true);
    expect(screen.getByRole('radio', { name: 'Opción A: 3' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  });

  it('with no question: the free text field sends and clears', async () => {
    const onSend = await renderDock(null);
    const field = screen.getByLabelText('Escribe tu respuesta');
    await fireEvent.changeText(field, 'No sé qué es amplificar');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(onSend).toHaveBeenCalledWith({
      kind: 'text',
      text: 'No sé qué es amplificar',
      via: 'keyboard',
    });
    expect(screen.getByLabelText('Escribe tu respuesta').props.value).toBe('');
  });

  it('names every control (M05-R21)', async () => {
    await renderDock(question({ options }));
    expect(expectNamedControls()).toEqual(
      expect.arrayContaining(['Opción A: 3', 'Opción B: 4', 'Enviar']),
    );
  });
});

describe('M05-R13 kinds that come in M05b', () => {
  it.each(['fill_blanks', 'ordering', 'matching', 'math_procedure', 'photo_answer'] as const)(
    '%s shows the question and a calm note, with nothing to send',
    async (type) => {
      await renderDock(question({ type, stem: 'Ordena los números.' }));
      expect(screen.getByRole('header', { name: 'Pregunta: Ordena los números.' })).toBeTruthy();
      expect(
        screen.getByText('Este tipo de respuesta llega pronto. Pídele a Frankie otro ejemplo.'),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull();
    },
  );
});
