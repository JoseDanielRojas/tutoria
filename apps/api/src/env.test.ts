import { describe, expect, it } from 'vitest';
import { EnvError, loadEnv } from './env.ts';

const base = { DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' };

describe('env loader (specs/backend.md §17)', () => {
  it('applies defaults in development', () => {
    const env = loadEnv(base);
    expect(env).toMatchObject({ NODE_ENV: 'development', PORT: 3000, LOG_LEVEL: 'info' });
  });

  it('requires DATABASE_URL and reports only key names', () => {
    expect(() => loadEnv({ ANTHROPIC_API_KEY: 'sk-secret' })).toThrow(EnvError);
    try {
      loadEnv({ ANTHROPIC_API_KEY: 'sk-secret', PORT: 'nope' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EnvError);
      const e = err as EnvError;
      expect([...e.invalidKeys].sort()).toEqual(['DATABASE_URL', 'PORT']);
      expect(e.message).not.toContain('sk-secret');
    }
  });

  it('requires every §17 secret in production', () => {
    try {
      loadEnv({ ...base, NODE_ENV: 'production', ANTHROPIC_API_KEY: 'x' });
      expect.unreachable();
    } catch (err) {
      const keys = (err as EnvError).invalidKeys;
      expect(keys).toContain('SUPABASE_JWKS_URL');
      expect(keys).toContain('TOKEN_ENCRYPTION_KEY');
      expect(keys).not.toContain('ANTHROPIC_API_KEY');
    }
  });

  it('treats empty strings as unset', () => {
    expect(loadEnv({ ...base, SENTRY_DSN: '' }).SENTRY_DSN).toBeUndefined();
  });
});
