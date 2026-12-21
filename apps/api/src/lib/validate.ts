import type { Context } from 'hono';
import { z } from 'zod';
import { AppError } from './errors.ts';
import type { AppEnv } from './hono-env.ts';

/** Parses the JSON body with a contracts schema [BE-X-01]. Bad JSON or schema → `VALIDATION`. */
export async function parseJson<T extends z.ZodType>(
  c: Context<AppEnv>,
  schema: T,
): Promise<z.output<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError('VALIDATION', undefined, 'Invalid JSON body');
  }
  return schema.parse(raw);
}

/** Parses the query string with a contracts schema [BE-X-01]. Invalid → `VALIDATION`. */
export function parseQuery<T extends z.ZodType>(c: Context<AppEnv>, schema: T): z.output<T> {
  return schema.parse(c.req.query());
}

const IdParam = z.guid();

/** Path id; anything that is not a uuid cannot exist → `NOT_FOUND`. */
export function parseId(value: string | undefined): string {
  const parsed = IdParam.safeParse(value);
  if (!parsed.success) throw new AppError('NOT_FOUND');
  return parsed.data;
}
