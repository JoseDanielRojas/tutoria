import { defineConfig } from 'vitest/config';

export const config = defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      // BE-ENG-18: every transition of the pillar state machine is unit-tested.
      thresholds: {
        'src/pillar-machine.ts': { statements: 100, branches: 100, functions: 100, lines: 100 },
      },
    },
  },
});

// Vitest loads its config through a default export.
// eslint-disable-next-line no-restricted-syntax
export default config;
