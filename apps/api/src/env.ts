import { z } from 'zod';

// Environment variables (specs/backend.md §17). Validated once at startup; never log values.
// Optional in development/test so the skeleton boots before every integration exists;
// `PRODUCTION_REQUIRED` are enforced when NODE_ENV=production.
const optionalString = z.string().min(1).optional();
const optionalUrl = z.url().optional();

/** An origin as browsers send it: scheme + host (+ port), no path or trailing slash. */
const Origin = z.url({ protocol: /^https?$/ }).refine((v) => new URL(v).origin === v, {
  message: 'expected an origin like https://app.example.com',
});

// BE-X-11: comma-separated origins; empty or unset = no cross-origin access.
const CorsOrigins = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((o) => o.trim())
      .filter((o) => o !== ''),
  )
  .pipe(z.array(Origin));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.url(),
  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  SUPABASE_JWKS_URL: optionalUrl,
  STUDENT_TOKEN_PRIVATE_KEY: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  VOYAGE_API_KEY: optionalString,
  TOKEN_ENCRYPTION_KEY: optionalString,
  EXPO_ACCESS_TOKEN: optionalString,
  RESEND_API_KEY: optionalString,
  SENTRY_DSN: optionalUrl,
  // Only behind a proxy that overwrites X-Forwarded-For (Fly sets Fly-Client-IP instead).
  TRUST_X_FORWARDED_FOR: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  CORS_ALLOWED_ORIGINS: CorsOrigins,
});

const PRODUCTION_REQUIRED = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_JWKS_URL',
  'STUDENT_TOKEN_PRIVATE_KEY',
  'ANTHROPIC_API_KEY',
  'VOYAGE_API_KEY',
  'TOKEN_ENCRYPTION_KEY',
  'EXPO_ACCESS_TOKEN',
  'RESEND_API_KEY',
  'SENTRY_DSN',
] as const satisfies readonly (keyof z.infer<typeof EnvSchema>)[];

export const Env = EnvSchema.superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return;
  for (const key of PRODUCTION_REQUIRED) {
    if (env[key] === undefined) {
      ctx.addIssue({ code: 'custom', path: [key], message: 'required in production' });
    }
  }
});
export type Env = z.infer<typeof Env>;

export class EnvError extends Error {
  constructor(readonly invalidKeys: readonly string[]) {
    // Only key names: values may be secrets.
    super(`Invalid environment variables: ${invalidKeys.join(', ')}`);
    this.name = 'EnvError';
  }
}

/** Parses and validates the environment. Throws `EnvError` listing only the invalid key names. */
export function loadEnv(source: Readonly<Record<string, string | undefined>> = process.env): Env {
  // Treat empty strings as unset (common in .env files).
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const result = Env.safeParse(cleaned);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((i) => String(i.path[0] ?? '?')))];
    throw new EnvError(keys);
  }
  return result.data;
}
