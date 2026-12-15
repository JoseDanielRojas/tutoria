import { cssToReactNativeRuntime } from 'react-native-css-interop/css-to-rn';
import postcss from 'postcss';
import tailwind from 'tailwindcss';

import { tap } from './tokens';

// The app's own Tailwind config (NativeWind preset included), as Metro compiles it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('../../tailwind.config.js') as { content: string[] };

async function compile(className: string): Promise<string> {
  const { css } = await postcss([
    tailwind({ ...config, content: [{ raw: `<View className="${className}" />` }] } as never),
  ]).process('@tailwind utilities;', { from: undefined });
  return css;
}

const flat = (css: string) => css.replace(/\s+/g, ' ');

describe('X01-R16 M03-R19 tap targets', () => {
  it('M03-AC11 min-h-tap and min-w-tap are 44 pt, and 48 dp under the Android condition', async () => {
    const css = flat(await compile('min-h-tap min-w-tap'));
    expect(tap).toEqual({ ios: 44, android: 48 });
    expect(css).toContain('.min-h-tap { min-height: 44px; }');
    expect(css).toContain('.min-w-tap { min-width: 44px; }');
    // NativeWind's `android:` condition; browsers never match it, so web keeps 44 px.
    expect(css).toContain('@media (display-mode: android) { .min-h-tap { min-height: 48px; } }');
    expect(css).toContain('@media (display-mode: android) { .min-w-tap { min-width: 48px; } }');
  });

  it('M03-AC11 NativeWind compiles it to 44, then 48 only where display-mode is android', async () => {
    const native = cssToReactNativeRuntime(await compile('min-h-tap'));
    const rules: unknown = native.rules;
    const byName =
      rules instanceof Map
        ? (Object.fromEntries(rules) as Record<string, unknown>)
        : (rules as Record<string, unknown>);
    const rule = JSON.stringify(byName['min-h-tap']);
    expect(rule).toMatch(/"minHeight":44.*"display-mode".*"android".*"minHeight":48/);
  });

  it('X01-R16 there is no fixed-size h-tap, w-tap or min-h-tap-android to reach for', async () => {
    const css = await compile('h-tap w-tap min-h-tap-android');
    expect(css).not.toMatch(/\.(h-tap|w-tap|min-h-tap-android)\b/);
  });
});
