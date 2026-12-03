import { levelVariables } from './levels';

// The app has no Node types; read the file through Jest's own module loader.
declare const __dirname: string;
const { readFileSync } = jest.requireActual<{
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('fs');
const { join } = jest.requireActual<{ join: (...parts: string[]) => string }>('path');

describe('X01-R04 global type ramp defaults', () => {
  it('X01-R04 src/global.css declares the primary ramp, so text outside a provider is sized', () => {
    const css = readFileSync(join(__dirname, '..', 'global.css'), 'utf8');
    for (const [name, value] of Object.entries(levelVariables('primary'))) {
      expect(css).toContain(`${name}: ${value};`);
    }
  });
});
