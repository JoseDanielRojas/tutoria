// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const i18next = require('eslint-plugin-i18next');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'node_modules/*', '*.config.js', 'src/theme/tokens.js'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { i18next },
    rules: {
      // FE-X-04: no user-facing text outside packages/i18n.
      'i18next/no-literal-string': [
        'error',
        {
          mode: 'jsx-only',
          // Only attributes a user sees or hears; technical props (className, href, roles) are not text.
          'jsx-attributes': {
            include: [
              'accessibilityLabel',
              'accessibilityHint',
              'aria-label',
              'placeholder',
              'title',
              'alt',
            ],
          },
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'import/no-default-export': 'off',
    },
  },
  {
    files: ['src/**/*.test.{ts,tsx}'],
    rules: { 'i18next/no-literal-string': 'off' },
  },
]);
