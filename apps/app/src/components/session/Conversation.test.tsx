import { screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';

import type { ConversationMessage } from '@/features/session/session-reducer';
import { renderWithProviders, withProviders } from '@/test/render';

import { Conversation } from './Conversation';

const tutor = (key: string, content: string): ConversationMessage => ({
  key,
  role: 'tutor',
  content,
  input: null,
  components: [],
  grading: null,
  safety: null,
});

describe('M05-R06 math in tutor messages', () => {
  it('renders a finished message with math through MathText and plain ones as text', async () => {
    await renderWithProviders(
      <Conversation
        view={{
          messages: [tutor('a', 'Mira: $\\frac{1}{2}$'), tutor('b', 'Cuesta $5 y $10.')],
          streaming: null,
          pendingTurn: null,
        }}
        onRetry={jest.fn()}
      />,
    );
    expect(screen.getByTestId('math-text')).toHaveTextContent('Mira: $\\frac{1}{2}$');
    expect(screen.getAllByTestId('math-text')).toHaveLength(1);
    expect(screen.getByText('Cuesta $5 y $10.')).toBeTruthy();
  });

  it('M05-R24 hides the language marks, which only steer read-aloud', async () => {
    await renderWithProviders(
      <Conversation
        view={{
          messages: [tutor('a', 'Di :en[apple] otra vez.')],
          streaming: null,
          pendingTurn: null,
        }}
        onRetry={jest.fn()}
      />,
    );
    expect(screen.getByText('Di apple otra vez.')).toBeTruthy();
  });

  it('keeps the streaming text plain until the message is complete', async () => {
    await renderWithProviders(
      <Conversation
        view={{
          messages: [],
          streaming: {
            turnId: 't1',
            text: 'Mira: $\\frac{1}{2}$',
            components: [],
            safety: null,
            celebrate: false,
          },
          pendingTurn: null,
        }}
        onRetry={jest.fn()}
      />,
    );
    expect(screen.queryByTestId('math-text')).toBeNull();
    // Hidden from screen readers while it streams (M05-R21).
    expect(
      screen.getByText(/Mira: \$\\frac\{1\}\{2\}\$/, { includeHiddenElements: true }),
    ).toBeTruthy();
  });
});

describe('M05-R21 screen reader announcements', () => {
  const view = (messages: ConversationMessage[], streamingText: string | null = null) => ({
    messages,
    streaming: streamingText
      ? { turnId: 't', text: streamingText, components: [], safety: null, celebrate: false }
      : null,
    pendingTurn: null,
  });

  it('announces a completed tutor message once, in words, and not the ones already there', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const old = tutor('a', 'Hola de nuevo.');
    const { rerender } = await renderWithProviders(
      <Conversation view={view([old])} onRetry={jest.fn()} />,
    );
    expect(announce).not.toHaveBeenCalled();

    const done = tutor('b', 'Di :en[apple]. Mira: $\\frac{1}{2}$');
    await rerender(withProviders(<Conversation view={view([old, done])} onRetry={jest.fn()} />));
    await rerender(withProviders(<Conversation view={view([old, done])} onRetry={jest.fn()} />));
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls[0]?.[0]).toBe('Di apple. Mira: 1/2');
    announce.mockRestore();
  });

  it('says the grading result first, then Frankie’s answer, in one announcement', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const answer: ConversationMessage = {
      key: 's',
      role: 'student',
      content: '',
      input: { kind: 'choice', questionId: 'q', optionIds: ['b'] },
      components: [],
      grading: null,
      safety: null,
    };
    const { rerender } = await renderWithProviders(
      <Conversation view={view([answer])} onRetry={jest.fn()} />,
    );
    const graded = {
      ...answer,
      grading: { questionId: 'q', correct: false, score: 0, feedback: 'Fíjate abajo.' },
    };
    await rerender(
      withProviders(
        <Conversation view={view([graded, tutor('t', 'Probemos otra.')])} onRetry={jest.fn()} />,
      ),
    );
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Casi. Mira esto: Fíjate abajo. Probemos otra.');
    expect(screen.getByLabelText('Casi. Mira esto: Fíjate abajo.')).toBeTruthy();
    announce.mockRestore();
  });

  it('keeps the streaming text away from screen readers', async () => {
    await renderWithProviders(
      <Conversation view={view([], 'Hoy vemos frac')} onRetry={jest.fn()} />,
    );
    expect(screen.queryByText(/Hoy vemos frac/)).toBeNull();
    expect(
      screen.getByText(/Hoy vemos frac/, { includeHiddenElements: true }).props
        .importantForAccessibility,
    ).toBe('no-hide-descendants');
  });

  it('web: the completed message goes to a polite live region', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const { rerender } = await renderWithProviders(
      <Conversation view={view([])} onRetry={jest.fn()} />,
    );
    await rerender(
      withProviders(
        <Conversation view={view([tutor('b', 'Muy bien. **Sigamos.**')])} onRetry={jest.fn()} />,
      ),
    );
    const live = screen.getByText('Muy bien. Sigamos.');
    expect(live.props.accessibilityLiveRegion).toBe('polite');
  });
});
