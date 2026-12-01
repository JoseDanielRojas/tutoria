// Expo's default config already handles pnpm workspaces (monorepo watch folders).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Absolute paths: the dev server may be started from the monorepo root (turbo, `expo start apps/app`).
module.exports = withNativeWind(config, {
  input: path.join(__dirname, 'src/global.css'),
  configPath: path.join(__dirname, 'tailwind.config.js'),
});
