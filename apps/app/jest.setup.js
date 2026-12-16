/* global jest */
// Native modules without a JS implementation in Jest.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Expo DOM components ('use dom') run in a web view on native, which Jest cannot run. Component
// tests see their props as plain text instead; the HTML they render is tested in board-html.test.ts.
jest.mock('./src/components/session/Whiteboard', () => {
  const { Text, View } = require('react-native');
  const source = (block) =>
    block.kind === 'markdown'
      ? block.text
      : block.kind === 'formula'
        ? block.latex
        : block.kind === 'diagram'
          ? block.mermaid
          : block.kind === 'steps'
            ? block.steps.join('\n')
            : null;
  return {
    __esModule: true,
    default: ({ blocks, labels }) => (
      <View testID="whiteboard">
        {blocks.map((block, i) => (
          <Text key={i}>{source(block) ?? labels.page}</Text>
        ))}
      </View>
    ),
  };
});
jest.mock('./src/components/session/MathText', () => {
  const { Text } = require('react-native');
  return { __esModule: true, default: ({ text }) => <Text testID="math-text">{text}</Text> };
});
