import { screen } from '@testing-library/react-native';

import type { ConversationMessage } from '@/features/session/session-reducer';
import { renderWithProviders } from '@/test/render';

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
    expect(screen.getByText(/Mira: \$\\frac\{1\}\{2\}\$/)).toBeTruthy();
  });
});
