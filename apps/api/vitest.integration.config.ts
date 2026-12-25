import { defineConfig } from 'vitest/config';

// Integration tests need a database with the migrations applied (TEST_DATABASE_URL).
export const config = defineConfig({
  test: { include: ['src/**/*.int.test.ts'], fileParallelism: false, testTimeout: 20_000 },
});

// Vitest loads its config through a default export.
// eslint-disable-next-line no-restricted-syntax
export default config;
